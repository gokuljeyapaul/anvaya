import type { DatabasePort } from '../../integrations/ports'
import { oldDraft } from '../letters'
import { UNUSED, UNUSED_BUT_FOR_DRAFTS } from '../media'
import type { Kind } from './kinds'

/** Longer than anybody will wait, and no more than Postgres can count back. */
const MOST_DAYS = 100_000
export const asDays = (days: number) => Math.min(days, MOST_DAYS)

const olderThan = (since: string) => `${since} < now() - $1::int * interval '1 day'`

/** Never finished, refused, or never put to use. */
export const UNUSED_UPLOAD = `deleted_at is null and ${olderThan('created_at')} and ${UNUSED}`

/** The same, once the drafts that are as old have gone. */
export const UNUSED_UPLOAD_LATER = `deleted_at is null and ${olderThan('created_at')} and ${UNUSED_BUT_FOR_DRAFTS}
  and not exists (
    select 1 from letter_draft_media join letter_draft on letter_draft.id = draft_id
     where media_id = media.id and not ${oldDraft('$1')})`

/** Days, not moments, because opening a circle is noted once a day. It always gets its last day in full. */
export const QUIET = `opened_on < (now() at time zone 'utc')::date - $1::int`

interface Rows {
  table: string
  key: string
  /** Since when a row is over, as SQL. Null for one that isn't. */
  since: string
  /** It goes as soon as it is over, however long the others of its kind are kept. */
  atOnce?: true
}

/** What is only rows, with no files, and what nothing else depends on. This is the only place that says when it is over. */
const ROWS: Partial<Record<Kind, Rows[]>> = {
  endedLinks: [
    { table: 'link', key: 'id', since: 'least(used_at, cancelled_at, expires_at)' },
    { table: 'invitation', key: 'id', since: 'least(joined_at, declined_at, expires_at)' },
    { table: 'passkey_challenge', key: 'challenge_hash', since: 'expires_at', atOnce: true },
    { table: 'guess', key: 'key', since: 'ends_at' },
    { table: 'sent_once', key: 'id', since: 'made_at' },
    { table: 'child_view', key: 'session_hash', since: 'expires_at', atOnce: true },
    { table: 'admin_session', key: 'token_hash', since: 'expires_at', atOnce: true },
  ],
  finishedWork: [{ table: 'job', key: 'id', since: `case when status = 'done' then finished_at end` }],
  failedWork: [
    { table: 'job', key: 'id', since: `case when status = 'failed' then finished_at end` },
    { table: 'letter_job', key: 'id', since: `case when status = 'failed' then finished_at end` },
    { table: 'reading_job', key: 'reading_id', since: `case when status = 'failed' then finished_at end` },
    { table: 'event', key: 'id', since: 'set_aside_at' },
  ],
  records: [
    { table: 'spending', key: 'day', since: 'day' },
    // What was found to be sexual with a child stays known, by its fingerprint.
    { table: 'safety_look', key: 'print', since: `case when about is distinct from 'child_sexual' then began_at end` },
    { table: 'clean_up', key: 'id', since: 'made_at' },
  ],
}

export const rowsOf = (kind: Kind): Rows[] => ROWS[kind] ?? []

export async function countRows(db: DatabasePort, { table, since, atOnce }: Rows, days: number): Promise<number> {
  const [found] = await db.query<{ count: number }>(
    `select count(*)::int as count from ${table} where ${olderThan(since)}`,
    [atOnce ? 0 : asDays(days)],
  )
  return found?.count ?? 0
}

/** One batch. What another clean-up is just clearing is left to it. */
export async function deleteRows(
  db: DatabasePort,
  { table, key, since, atOnce }: Rows,
  days: number,
  batch: number,
): Promise<number> {
  const deleted = await db.query(
    `delete from ${table} where ${key} = any (array(
       select ${key} from ${table} where ${olderThan(since)} order by ${key} limit $2 for update skip locked))
     returning 1`,
    [atOnce ? 0 : asDays(days), batch],
  )
  return deleted.length
}
