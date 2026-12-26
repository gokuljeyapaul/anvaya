import type { PersonId } from '@anvaya/shared'
import { isClosedForGood, isSaidByTwo } from '../../access/safe'
import type { DatabasePort } from '../../integrations/ports'
import { circlesOf } from './things'
import type { Which } from './things'

export interface Known {
  /** A look found it, two people said so, an admin agreed, or there is an order. */
  isClosed: boolean
  /** A look found it, so it finds it in every copy. */
  isFound: boolean
  /** That alone is enough, whatever else was said. */
  isSaidByTwo: boolean
  /** Only one person said so. */
  isSuspected: boolean
}

export interface Due {
  path: string
  /** Null until somebody could read it. */
  print: string | null
  becauseOf: string
  at: string
}

export interface Suspicion {
  paths: string[]
  thing: Which & { author: PersonId | null }
  by: PersonId
  isSaidByTwo: boolean
}

/** As SQL, of the file at $1. */
const PRINT = '(select print from media where path = $1)'
/** Always in the same order, so that two who change several can't wait for each other. As SQL. */
export const inOrder = (which: string) =>
  `(path, because_of) in (select path, because_of from closed_file where ${which} order by path collate "C", because_of for update)`

/** What was said of a file, by fingerprint, once for each thing it was said about. Owns: closed_file. */
export function createClosedFiles(db: DatabasePort) {
  return {
    /** Null when nobody said anything. Both are false when an admin said that it is fine. */
    async find(print: string): Promise<Known | null> {
      const [known] = await db.query<Known>(
        `select ${isClosedForGood} as "isClosed", bool_or(state = 'closed' and is_found) as "isFound",
                ${isSaidByTwo} as "isSaidByTwo", bool_or(state in ('suspected', 'unclear')) as "isSuspected"
           from closed_file where print = $1 and (state <> 'fine' or about is not null) having count(*) > 0`,
        [print],
      )
      return known ?? null
    },

    /** Whether one of these files was reported when it was from this author, or in a circle that this is in. */
    async isReportedHere(paths: string[], thing: Suspicion['thing']): Promise<boolean> {
      const found = await db.query(
        `select 1 from closed_file join media using (print)
          where media.path = any($2::text[]) and state in ('suspected', 'unclear')
            and (author_id = $3 or circle_ids && array(${circlesOf(thing)})) limit 1`,
        [thing.id, paths, thing.author],
      )
      return found.length > 0
    },

    /**
     * Whether one of these files is closed because of something else, for everybody or where this is. Or because of this,
     * once that is sure: a yes about a child has taken that back already, and no other yes does.
     */
    async isClosedBesides(paths: string[], thing: Suspicion['thing']): Promise<boolean> {
      const found = await db.query(
        `select 1 from media join closed_file said on said.print = media.print or said.path = media.path
          where media.path = any($2::text[]) and (because_of <> $1::uuid or state = 'closed')
          having bool_or(state in ('closed', 'unclear')
                         or (state = 'suspected' and (author_id = $3 or circle_ids && array(${circlesOf(thing)}))))
              or count(distinct by_id) filter (where state = 'suspected') > 1`,
        [thing.id, paths, thing.author],
      )
      return found.length > 0
    },

    /**
     * Part of the report, so that it isn't lost. Two people make sure of it. Whoever has had an
     * answer from an admin about a file closes it nowhere a second time. Anybody else does, whatever an admin said.
     */
    async suspect({ paths, thing, by, isSaidByTwo: isSure }: Suspicion): Promise<void> {
      await db.query(
        `insert into closed_file (path, because_of, by_id, state, author_id, circle_ids, print, about, said_by)
         select path, $2::uuid, $3::uuid, $4, $5::uuid, array(${circlesOf(thing, '$2')}),
                (select print from media where media.path = said.path), 'child_sexual', array[$3::uuid]
           from unnest($1::text[]) said (path)
          where not exists (select 1 from closed_file before where $3::uuid = any(answered)
                             and (before.path = said.path or before.print = (select print from media where media.path = said.path)))
          order by path collate "C"
         on conflict (path, because_of) do update set said_at = clock_timestamp(), due_at = now(), about = excluded.about,
                said_by = array_append(array_remove(closed_file.said_by, $3::uuid), $3::uuid),
                by_id = case when closed_file.state = 'fine' then excluded.by_id else closed_file.by_id end,
                author_id = case when closed_file.state = 'fine' then excluded.author_id else closed_file.author_id end,
                circle_ids = case when closed_file.state = 'fine' then excluded.circle_ids else closed_file.circle_ids end,
                state = case when closed_file.state = 'fine' then excluded.state
                             when closed_file.by_id is distinct from excluded.by_id then 'closed'
                             when closed_file.state in ('closed', 'unclear') and excluded.state <> 'closed' then closed_file.state
                             else excluded.state end`,
        [paths, thing.id, by, isSure ? 'closed' : 'suspected', thing.author],
      )
    },

    /** By a look. */
    async found(path: string, becauseOf: string): Promise<void> {
      await db.query(
        `insert into closed_file (path, because_of, print, state, about, is_found)
         values ($1, $2, ${PRINT}, 'closed', 'child_sexual', true)
         on conflict (path, because_of) do update
           set state = 'closed', about = excluded.about, is_found = true, said_at = clock_timestamp(), due_at = now()
          where closed_file.state <> 'fine' and not (closed_file.state = 'closed' and closed_file.is_found)`,
        [path, becauseOf],
      )
    },

    /** By an admin. The last time counts. `about` is null for an order. */
    async decide(path: string, becauseOf: string, state: 'closed' | 'fine', about: 'child_sexual' | null) {
      await db.query(
        `insert into closed_file (path, because_of, print, state, about) values ($1, $2, ${PRINT}, $3, $4)
         on conflict (path, because_of) do update
           set state = excluded.state, about = excluded.about, said_at = clock_timestamp(), due_at = now(),
               answered = case when $3 = 'fine' then closed_file.answered || closed_file.said_by else closed_file.answered end,
               said_by = case when $3 = 'fine' then '{}' else closed_file.said_by end`,
        [path, becauseOf, state, about],
      )
    },

    async notePrint(path: string, print: string): Promise<void> {
      await db.query(
        `update closed_file set print = $2, said_at = clock_timestamp() where ${inOrder('path = $1 and print is null')}`,
        [path, print],
      )
    },

    /** The one that waits longest. Whoever takes it and stops halfway leaves it to the next. */
    async takeDue(): Promise<Due | null> {
      const [due] = await db.query<Due>(
        `update closed_file set due_at = now() + interval '2 minutes'
          where (path, because_of) = (select path, because_of from closed_file where due_at <= now()
                                       order by due_at limit 1 for update skip locked)
         returning path, print, because_of as "becauseOf", due_at::text as at`,
      )
      return due ?? null
    },

    /** Unless somebody has said more meanwhile. */
    async done({ path, becauseOf, at }: Due, isAnswered: boolean): Promise<void> {
      await db.query(
        `update closed_file set due_at = case when $4 then null else now() + interval '1 hour' end
          where path = $1 and because_of = $2 and due_at = $3::timestamptz`,
        [path, becauseOf, at, isAnswered],
      )
    },

    /** After a strict look, or once two people have said so: that stays so when they leave. */
    async setSuspected(print: string, state: 'suspected' | 'unclear' | 'closed'): Promise<void> {
      await db.query(
        `update closed_file set state = $2, said_at = clock_timestamp()
          where ${inOrder(`print = $1 and state in ('suspected', 'unclear') and state <> $2`)}`,
        [print, state],
      )
    },
  }
}

export type ClosedFiles = ReturnType<typeof createClosedFiles>
