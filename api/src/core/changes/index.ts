import type { Changes, Gone, PersonId } from '@anvaya/shared'
import { KINDS } from '../../access/sight-kinds'
import { stillSeen } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { A_LETTER_HAS_LANDED } from '../letters'
import { A_QUESTION_HAS_OPENED } from '../stories'
import { createSeals } from './seals'

export { createLines } from './lines'
export type { Lines } from './lines'

/** Changes are kept for a day. A screen has to come back a little before that, so nothing goes that it hasn't heard. */
const LONGEST_AWAY_MS = 23 * 60 * 60 * 1000

export interface ChangesNeeds {
  db: DatabasePort
  linkSecret: string
  askAgainSeconds: number
  /** Whether there are live lines at all. */
  hasLive: boolean
  now: () => Date
}

interface Heard {
  /** Which transactions had ended by now, as Postgres writes it. */
  seen: string
  isBehind: boolean
  /** The last rings for them got through, or are still to be tried. */
  isReached: boolean
  startAnew: boolean
  hasNew: boolean
  gone: Gone[]
}

/** What the minute's one look found. */
export interface Due {
  /** A letter has landed or a question has opened, and nobody was told yet. */
  hasToTell: boolean
  hasToMove: boolean
  /** An open page has yet to hear that something is new, or its line has yet to end. */
  hasToRing: boolean
}

/** What an open screen has to take away, and whether there is anything new. Owns: change. */
export function createChanges({ db, linkSecret, askAgainSeconds, hasLive, now }: ChangesNeeds) {
  const seals = createSeals(linkSecret)

  return {
    /** One question to the database, and another only when something has gone. */
    async since(person: PersonId, before: string | undefined): Promise<Changes> {
      const last = before === undefined ? null : await placeIn(person, before)
      const [heard] = await db.query<Heard>(HEARD, [person, last])
      if (!heard) throw new Error('The database did not say what has changed')
      const next = await seals.write(person, `${String(now().getTime())} ${shortened(heard.seen)}`)
      const rest = { live: hasLive && heard.isReached, next, askAgainInSeconds: askAgainSeconds }
      if (last === null || heard.isBehind || heard.startAnew)
        return { startAnew: true, gone: [], hasNew: false, ...rest }
      return { startAnew: false, gone: await reallyGone(person, heard.gone), hasNew: heard.hasNew, ...rest }
    },

    /**
     * Every minute, all in one statement: tells of what the clock has opened meanwhile, and forgets what is old.
     * Says too whether somebody has yet to be told of a letter or a question, and whether a file has yet to move.
     */
    async tick(): Promise<Due> {
      const [due] = await db.query<Due>(EVERY_MINUTE, [now().toISOString()])
      if (!due) throw new Error('The database did not say what there is to do')
      return due
    },
  }

  /** Null when we never wrote it for them, or too long ago. */
  async function placeIn(person: PersonId, before: string): Promise<string | null> {
    const [at, seen] = ((await seals.read(person, before)) ?? '').split(' ')
    if (!seen || now().getTime() - Number(at) > LONGEST_AWAY_MS) return null
    return seen
  }

  /** What they can see again, or somewhere else, stays. */
  async function reallyGone(person: PersonId, gone: Gone[]): Promise<Gone[]> {
    if (gone.length === 0) return []
    const at = now()
    const things = gone.map(({ kind, id }) => (kind === 'letter' ? { kind, id, now: at } : { kind, id }))
    const still = new Set((await stillSeen(db, person, things)).map(({ id }) => id))
    return gone.filter(({ id }) => !still.has(id))
  }
}

/** A database that was put back from a backup counts from further back. */
const HEARD = `
  select pg_current_snapshot()::text as seen,
         not exists (select 1 from change where person_id = $1 and rung_at is null and ring_failed) as "isReached",
         coalesce($2::text::pg_snapshot is not null
           and pg_snapshot_xmax($2::text::pg_snapshot) > pg_snapshot_xmax(pg_current_snapshot()), false) as "isBehind",
         coalesce(bool_or(what = 'everything'), false) as "startAnew", coalesce(bool_or(what = 'new'), false) as "hasNew",
         coalesce(json_agg(distinct jsonb_build_object('kind', kind, 'id', thing_id)) filter (where what = 'gone'), '[]')
           as gone
    from change
   where person_id = $1 and made_by >= pg_snapshot_xmin($2::text::pg_snapshot)
     and not pg_visible_in_snapshot(made_by, $2::text::pg_snapshot)`

const opened = (kind: 'post' | 'memory') => `
  opened_${kind} as (
    update ${kind}_circle set told_at = now()
     where (${kind}_id, circle_id) in (
       select ${kind}_id, circle_id from ${kind}_circle waited
        where told_at is null and shared_at <= now()
          and exists (select 1 from safety_check looked where looked.${kind}_id = waited.${kind}_id and looked.status = 'fine')
        order by ${kind}_id, circle_id limit 1000 for update skip locked)
    returning ${kind}_id as id, circle_id)`
/** Only those in the circle where it opened, and not whoever could see it before, somewhere else or as its author. */
const readers = (kind: 'post' | 'memory') => `
  select watcher.id from opened_${kind} opened join ${kind} on ${kind}.id = opened.id
    join circle_member member on member.circle_id = opened.circle_id and member.removed_at is null
    join person watcher on watcher.id = member.person_id
   where watcher.login_id is not null and watcher.id <> ${kind}.${kind === 'post' ? 'author_id' : 'owner_id'} and ${KINDS[kind].sees}
     and not exists (
       select 1 from ${kind}_circle elsewhere join circle_member also on also.circle_id = elsewhere.circle_id
        where elsewhere.${kind}_id = ${kind}.id and elsewhere.told_at is not null and elsewhere.shared_at <= now()
          and also.person_id = watcher.id and also.removed_at is null)`

const EVERY_MINUTE = `
  with old as (delete from change where created_at < now() - interval '1 day'),
       ended_by_now as (delete from hang_up where wanted_at < now() - interval '1 hour'),
       ended as (delete from file_link where until < now()),
       ${opened('post')}, ${opened('memory')},
       told as (
         insert into change (person_id, what) select distinct id, 'new' from (${readers('post')} union ${readers('memory')}) reader
         returning 1)
  select exists (select 1 from file_place where move_wanted_at is not null or left_behind <> '{}') as "hasToMove",
         exists (select 1 from told) or exists (select 1 from change where rung_at is null)
           or exists (select 1 from hang_up) as "hasToRing",
         ${A_LETTER_HAS_LANDED} or ${A_QUESTION_HAS_OPENED} as "hasToTell"`

const MOST_WRITTEN = 90

/**
 * Written as first:next:those that go on. When many go on at once, that gets too long. Then we remember less, and say
 * a few things twice.
 */
export function shortened(seen: string): string {
  if (seen.length <= MOST_WRITTEN) return seen
  const [first = '', , going = ''] = seen.split(':')
  const kept = going.split(',')
  let next = kept.pop() ?? first
  while (`${first}:${next}:${kept.join(',')}`.length > MOST_WRITTEN) next = kept.pop() ?? first
  return `${first}:${next}:${kept.join(',')}`
}

export type ChangesDoor = ReturnType<typeof createChanges>
