import type { ReadingId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { lastServed, noteServed, WAITED_LONGEST } from '../../served'

export interface ReadingJob {
  readingId: ReadingId
  /** How many pieces are paid for and kept. */
  pieces: number
  takes: number
  misses: number
  /** Given up on, because it kept interrupting whoever took it. It would otherwise come back for ever. */
  isOver: boolean
}

const MOST_MISSES = 5
const JOB = `reading_job.reading_id as "readingId", pieces, takes, misses, status = 'failed' as "isOver"`
/** Expects the reading's id and takes as $1 and $2. */
const STILL_MINE = `reading_id = $1 and takes = $2 and status = 'running'`
/** Longer than any one piece takes, and each piece starts this over. */
const STUCK = `(status = 'running' and started_at < now() - interval '10 minutes')`

/** Where a reading is kept, as SQL over `reading`. The same place every time it is tried. */
export const READING_PLACE = `'readings/' || reading.id`
export const placeOf = (readingId: ReadingId) => `readings/${readingId}`
export const pieceOf = (readingId: ReadingId, piece: number) => `${placeOf(readingId)}/${String(piece)}`
/** What is kept of it on the way, as SQL over `reading_job`. Once that is cleared, nobody needs the pieces. */
export const IS_A_PIECE = (path: string) => `${path} like 'readings/' || reading_job.reading_id || '/%'`

/** As SQL over `reading`, with its job joined if there is one. */
export const READING_STATUS = `case
  when reading.made_at is not null then 'ready'
  when reading_job.status in ('waiting', 'running') then 'waiting'
  else coalesce(reading_job.status, 'failed') end`

/** Nothing when it is there already, or somebody is at it. One that had failed goes on where it stopped. */
export async function beginReading(tx: DatabasePort, readingId: ReadingId): Promise<void> {
  await tx.query(
    `insert into reading_job (reading_id) select id from reading where id = $1 and made_at is null
     on conflict (reading_id) do update set status = 'waiting', misses = 0, finished_at = null
      where reading_job.status = 'failed'`,
    [readingId],
  )
}

/** Every file these have, or may just be getting. The readings must be locked by now. */
export async function filesOfReadings(tx: DatabasePort, ids: ReadingId[]): Promise<string[]> {
  const jobs = await tx.query<Pick<ReadingJob, 'readingId' | 'pieces'>>(
    `select reading_id as "readingId", pieces from reading_job
      where reading_id = any($1::uuid[]) order by reading_id for update`,
    [ids],
  )
  return [
    ...ids.map(placeOf),
    ...jobs.flatMap(({ readingId, pieces }) =>
      Array.from({ length: pieces + 1 }, (_, piece) => pieceOf(readingId, piece)),
    ),
  ]
}

/** Takes the next one, of each person in turn. Two workers never take the same one, and each runs at most once per round. */
export async function takeReadingJob(db: DatabasePort, round: string): Promise<ReadingJob | null> {
  const [job] = await db.query<ReadingJob>(
    `with next as (
       select reading_id, reading.asked_by as person
         from reading_job join reading on reading.id = reading_job.reading_id
         ${lastServed('reading.asked_by', 'reading')}
        where (status in ('waiting', 'daily_limit') or ${STUCK}) and (started_at is null or started_at < $1::timestamptz)
        order by ${WAITED_LONGEST}, reading_job.created_at, reading_id limit 1 for update of reading_job skip locked),
     ${noteServed('reading')}
     update reading_job
        set status = case when misses < $2 then 'running' else 'failed' end, started_at = clock_timestamp(),
            finished_at = case when misses < $2 then null else now() end, takes = takes + 1, misses = misses + 1
       from next where reading_job.reading_id = next.reading_id
     returning ${JOB}`,
    [round, MOST_MISSES],
  )
  return job ?? null
}

const changeMine = async (db: DatabasePort, job: ReadingJob, change: string, ...params: unknown[]) =>
  (
    await db.query(`update reading_job set ${change} where ${STILL_MINE} returning 1`, [
      job.readingId,
      job.takes,
      ...params,
    ])
  ).length > 0

/** False when it isn't ours any more. Getting further starts the counting of misses again. */
export const notePiece = (db: DatabasePort, job: ReadingJob, contentType: string) =>
  changeMine(db, job, 'pieces = pieces + 1, content_type = $3, misses = 1, started_at = clock_timestamp()', contentType)

/** Running out of money is not its fault, so it doesn't count as a miss. */
export const waitForMoney = (db: DatabasePort, job: ReadingJob) =>
  changeMine(db, job, `status = 'daily_limit', misses = misses - 1`)

export const giveUp = (db: DatabasePort, job: ReadingJob) =>
  changeMine(db, job, `status = 'failed', finished_at = now()`)

/** At the next round, or never when that was the last miss. */
export const tryAgain = (db: DatabasePort, job: ReadingJob) =>
  changeMine(
    db,
    job,
    `status = case when misses < $3 then 'waiting' else 'failed' end,
     finished_at = case when misses < $3 then null else now() end`,
    MOST_MISSES,
  )

/** Now there is something to hear. How many pieces it was made of, or null when it isn't ours any more. */
export async function finishReading(tx: DatabasePort, { readingId, takes }: ReadingJob): Promise<number | null> {
  // The reading before its job, as when somebody deletes it, so the two can't wait for each other.
  await tx.query('select 1 from reading where id = $1 for update', [readingId])
  const [done] = await tx.query<{ pieces: number }>(`delete from reading_job where ${STILL_MINE} returning pieces`, [
    readingId,
    takes,
  ])
  if (!done) return null
  await tx.query('update reading set made_at = now() where id = $1', [readingId])
  return done.pieces
}

export async function isGone(db: DatabasePort, { readingId }: ReadingJob): Promise<boolean> {
  return (await db.query('select 1 from reading where id = $1', [readingId])).length === 0
}
