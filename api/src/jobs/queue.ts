import type { TurnId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import type { WithoutAi } from './length'
import { lastServed, noteServed, WAITED_LONGEST } from '../served'

export type JobKind = 'transcribe' | 'translate' | 'suggest' | 'direct' | 'read_aloud'
export type JobStatus = 'waiting' | 'running' | 'done' | 'failed' | 'daily_limit' | WithoutAi

export interface Job {
  id: string
  turnId: TurnId
  kind: JobKind
  /** Which try this is. Every taking adds one, so it also tells whether somebody else has taken the job since. */
  attempts: number
  /** The outside job already paid for, whose result only has to be fetched. */
  externalId: string | null
}

const MOST_ATTEMPTS = 3
const JOB = `job.id, job.turn_id as "turnId", job.kind, job.attempts, job.external_id as "externalId"`
/** Expects the job's id and attempts as $1 and $2. */
const STILL_MINE = `id = $1 and attempts = $2 and status = 'running'`
/** Longer than any step takes. A job still running after this was interrupted, or never heard back. */
const STUCK = `(status = 'running' and started_at < now() - interval '30 minutes')`

export async function addJob(db: DatabasePort, turnId: TurnId, kind: JobKind): Promise<void> {
  await db.query('insert into job (turn_id, kind) values ($1, $2) on conflict (turn_id, kind) do nothing', [
    turnId,
    kind,
  ])
}

/** Marks a moment. Each job runs at most once per round, so a failing one can't spin. */
export async function startRound(db: DatabasePort): Promise<string> {
  // The counts of past days go along here, because this runs all the time anyway.
  await db.query(
    `with past as (delete from spending_share where day < (now() at time zone 'Asia/Kolkata')::date),
          long_ago as (delete from served where at < now() - interval '1 day')
     update job set status = 'failed', finished_at = now() where ${STUCK} and attempts >= $1`,
    [MOST_ATTEMPTS],
  )
  const [now] = await db.query<{ round: string }>('select clock_timestamp()::text as round')
  if (!now) throw new Error('The database has no clock')
  return now.round
}

/** A recording that may hold where it was made is copied without that first. */
const RECORDING_IS_READY = `not exists (
  select 1 from turn join media on media.path = turn.audio_path
   where turn.id = job.turn_id and media.status = 'waiting' and media.deleted_at is null)`

/** All who answer through the private links of one person take one turn, or many links would hold up everybody else. */
const WHOSE = 'case when author.login_id is null then thread.asked_by else author.id end'

/** Takes the next job, of each person in turn. Two workers never take the same one. The theatre waits until every caption of theirs is done. */
export async function takeJob(db: DatabasePort, round: string): Promise<Job | null> {
  const [job] = await db.query<Job>(
    `with next as (
       select job.id, ${WHOSE} as person from job join turn on turn.id = job.turn_id
         join person author on author.id = turn.author_id join thread on thread.id = turn.thread_id
         ${lastServed(WHOSE, 'story')}
        where (status in ('waiting', 'daily_limit') or ${STUCK}) and attempts < $1
          and (started_at is null or started_at < $2::timestamptz)
          and ${RECORDING_IS_READY}
        order by ${WAITED_LONGEST}, job.kind = 'direct', job.created_at, job.kind, job.id limit 1
          for update of job skip locked),
     ${noteServed('story')}
     update job set status = 'running', started_at = clock_timestamp(), attempts = attempts + 1
       from next where job.id = next.id
     returning ${JOB}`,
    [MOST_ATTEMPTS, round],
  )
  return job ?? null
}

/**
 * Takes the job a finished message is about. It may still be starting, because the message can come first.
 * Counts as a try, like `takeJob`.
 */
export async function takeAwaited(db: DatabasePort, externalId: string): Promise<Job | null> {
  const [job] = await db.query<Job>(
    `update job set status = 'running', started_at = clock_timestamp(), attempts = attempts + 1
      where external_id = $1 and status in ('running', 'waiting', 'daily_limit')
     returning ${JOB}`,
    [externalId],
  )
  return job ?? null
}

/** Notes the outside job just before it starts, while this one is still being worked on. */
export async function noteOutsideJob(db: DatabasePort, job: Job, externalId: string): Promise<void> {
  await db.query(`update job set external_id = $3 where ${STILL_MINE}`, [job.id, job.attempts, externalId])
}

/** The outside job is under way. Fetching what it makes gets its own tries. */
export async function waitForCallback(db: DatabasePort, job: Job, externalId: string): Promise<void> {
  await db.query(`update job set external_id = $3, attempts = 0 where ${STILL_MINE}`, [
    job.id,
    job.attempts,
    externalId,
  ])
}

/** False when somebody else has taken the job since. */
export async function finishJob(db: DatabasePort, job: Job): Promise<boolean> {
  const done = await db.query(`update job set status = 'done', finished_at = now() where ${STILL_MINE} returning id`, [
    job.id,
    job.attempts,
  ])
  return done.length === 1
}

/** Back in line, or given up on after the last attempt. */
export async function retryJob(db: DatabasePort, job: Job): Promise<void> {
  await stopJob(db, job, job.attempts < MOST_ATTEMPTS ? 'waiting' : 'failed')
}

/** Running out of money is not the job's fault, so it doesn't use up an attempt. */
export async function waitForMoney(db: DatabasePort, job: Job): Promise<void> {
  await stopJob(db, job, 'daily_limit', job.attempts - 1)
}

/** Nothing went wrong, so this is never tidied away as a failure, and still says why there is no text. */
export async function leaveWithoutAi(db: DatabasePort, job: Job, why: WithoutAi): Promise<void> {
  await stopJob(db, job, why)
}

export async function giveUpJob(db: DatabasePort, job: Job): Promise<void> {
  await stopJob(db, job, 'failed')
}

/** Goes back to the outside job it was taken with: one that failed to start is forgotten, a finished one is kept. */
async function stopJob(db: DatabasePort, job: Job, status: JobStatus, attempts = job.attempts): Promise<void> {
  await db.query(
    `update job set status = $3, attempts = $4, external_id = $5,
            finished_at = case when $3 = 'failed' then now() end
      where ${STILL_MINE}`,
    [job.id, job.attempts, status, attempts, job.externalId],
  )
}

export async function dropJobs(db: DatabasePort, turnId: TurnId): Promise<void> {
  await db.query('delete from job where turn_id = $1', [turnId])
}
