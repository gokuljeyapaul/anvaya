import type { TurnId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

export type JobKind = 'transcribe' | 'translate' | 'suggest' | 'direct' | 'read_aloud'
export type JobStatus = 'waiting' | 'running' | 'done' | 'failed' | 'daily_limit'

export interface Job {
  id: string
  turnId: TurnId
  kind: JobKind
}

const MOST_ATTEMPTS = 3
const JOB = `id, turn_id as "turnId", kind`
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
  await db.query(`update job set status = 'failed' where ${STUCK} and attempts >= $1`, [MOST_ATTEMPTS])
  const [now] = await db.query<{ round: string }>('select clock_timestamp()::text as round')
  if (!now) throw new Error('The database has no clock')
  return now.round
}

/** Takes the next job. Two workers never take the same one. The theatre waits until every caption is done. */
export async function takeJob(db: DatabasePort, round: string): Promise<Job | null> {
  const [job] = await db.query<Job>(
    `update job set status = 'running', started_at = clock_timestamp(), attempts = attempts + 1
      where id = (
        select id from job
         where (status in ('waiting', 'daily_limit') or ${STUCK}) and attempts < $1
           and (started_at is null or started_at < $2::timestamptz)
         order by kind = 'direct', created_at, kind, id limit 1 for update skip locked)
     returning ${JOB}`,
    [MOST_ATTEMPTS, round],
  )
  return job ?? null
}

export async function finishJob(db: DatabasePort, job: Job): Promise<boolean> {
  const done = await db.query(`update job set status = 'done' where id = $1 and status = 'running' returning id`, [
    job.id,
  ])
  return done.length === 1
}

/** Back in line, or given up on after the last attempt. */
export async function retryJob(db: DatabasePort, job: Job): Promise<void> {
  await db.query(`update job set status = case when attempts < $2 then 'waiting' else 'failed' end where id = $1`, [
    job.id,
    MOST_ATTEMPTS,
  ])
}

/** Running out of money is not the job's fault, so it doesn't use up an attempt. */
export async function waitForTomorrow(db: DatabasePort, job: Job): Promise<void> {
  await db.query(`update job set status = 'daily_limit', attempts = attempts - 1 where id = $1`, [job.id])
}

export async function waitForCallback(db: DatabasePort, job: Job, externalId: string): Promise<void> {
  await db.query('update job set external_id = $2 where id = $1', [job.id, externalId])
}

export async function jobAwaiting(db: DatabasePort, externalId: string): Promise<Job | null> {
  const [job] = await db.query<Job>(`select ${JOB} from job where external_id = $1 and status = 'running'`, [
    externalId,
  ])
  return job ?? null
}

export async function dropJobs(db: DatabasePort, turnId: TurnId): Promise<void> {
  await db.query('delete from job where turn_id = $1', [turnId])
}
