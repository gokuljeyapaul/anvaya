import type { PersonId } from '@anvaya/shared'
import { isClosedForGood } from '../../access/safe'
import type { DatabasePort } from '../../integrations/ports'

export interface Known {
  /** A look found it, two people said so, an admin agreed, or there is an order. */
  isClosed: boolean
  isOfAChild: boolean
  /** Only one person said so. */
  isSuspected: boolean
}

export interface Due {
  print: string
  becauseOf: string
  at: string
}

/** What was said of a file, by fingerprint, once for each thing it was said about. Owns: closed_file. */
export function createClosedFiles(db: DatabasePort) {
  return {
    /** Null when nobody said anything, and `isClosed` and `isSuspected` are false when an admin said that it is fine. */
    async find(print: string): Promise<Known | null> {
      const [known] = await db.query<Known>(
        `select ${isClosedForGood} as "isClosed", bool_or(state <> 'fine' and about is not null) as "isOfAChild",
                bool_or(state in ('suspected', 'unclear')) as "isSuspected"
           from closed_file where print = $1 and (state <> 'fine' or about is not null) having count(*) > 0`,
        [print],
      )
      return known ?? null
    },

    /** Two people make sure of it. What an admin said of this very thing stands. */
    async suspect(print: string, becauseOf: string, by: PersonId, isSaidByTwo: boolean): Promise<void> {
      await db.query(
        `insert into closed_file (print, because_of, by_id, state, about) values ($1, $2, $3, $4, 'child_sexual')
         on conflict (print, because_of) do update set said_at = clock_timestamp(), due_at = now(), about = excluded.about,
                state = case when closed_file.by_id is distinct from excluded.by_id then 'closed'
                             when closed_file.state = 'closed' then 'closed' else excluded.state end
          where closed_file.state <> 'fine'`,
        [print, becauseOf, by, isSaidByTwo ? 'closed' : 'suspected'],
      )
    },

    /** By a look, which finds it in every copy. `isNew` when it wasn't closed before that. */
    async found(print: string, becauseOf: string, isNew: boolean): Promise<void> {
      await db.query(
        `insert into closed_file (print, because_of, state, about, due_at)
         values ($1, $2, 'closed', 'child_sexual', case when $3 then now() end)
         on conflict (print, because_of) do update
           set state = 'closed', about = excluded.about, said_at = clock_timestamp(), due_at = excluded.due_at
          where closed_file.state not in ('fine', 'closed')`,
        [print, becauseOf, isNew],
      )
    },

    /** By an admin. The last time counts. `about` is null for an order. */
    async decide(print: string, becauseOf: string, state: 'closed' | 'fine', about: 'child_sexual' | null) {
      await db.query(
        `insert into closed_file (print, because_of, state, about) values ($1, $2, $3, $4)
         on conflict (print, because_of) do update
           set state = excluded.state, about = excluded.about, said_at = clock_timestamp(), due_at = now()`,
        [print, becauseOf, state, about],
      )
    },

    /** The one that waits longest. Whoever takes it and stops halfway leaves it to the next. */
    async takeDue(): Promise<Due | null> {
      const [due] = await db.query<Due>(
        `update closed_file set due_at = now() + interval '2 minutes'
          where (print, because_of) = (select print, because_of from closed_file where due_at <= now()
                                        order by due_at limit 1 for update skip locked)
         returning print, because_of as "becauseOf", due_at::text as at`,
      )
      return due ?? null
    },

    /** Unless somebody has said more meanwhile. */
    async done({ print, becauseOf, at }: Due, isAnswered = true): Promise<void> {
      await db.query(
        `update closed_file set due_at = case when $4 then null else now() + interval '1 hour' end
          where print = $1 and because_of = $2 and due_at = $3::timestamptz`,
        [print, becauseOf, at, isAnswered],
      )
    },

    async noteStrictLook(print: string, isFine: boolean): Promise<void> {
      await db.query(
        `update closed_file set state = $2, said_at = clock_timestamp()
          where print = $1 and state in ('suspected', 'unclear') and state <> $2`,
        [print, isFine ? 'suspected' : 'unclear'],
      )
    },
  }
}

export type ClosedFiles = ReturnType<typeof createClosedFiles>
