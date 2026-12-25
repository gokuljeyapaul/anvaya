import type { Language, LetterDraftId, LetterId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { WithoutAi } from '../length'
import { lastServed, noteServed, WAITED_LONGEST } from '../../served'

export type LetterJobKind = 'dictate' | 'read_pages' | 'translate' | 'forget'

export interface LetterJob {
  id: string
  kind: LetterJobKind
  draftId: LetterDraftId | null
  letterId: LetterId | null
  /** Who asked for a translation. Null for anything else, and once they have left. */
  askedBy: PersonId | null
  /** What to translate into. */
  language: Language | null
  externalId: string | null
  /** Somebody began to pay for this, and never said how it ended. */
  hasBegun: boolean
  takes: number
  starts: number
  misses: number
}

export const MOST_STARTS = 3
/** Looking and forgetting are free, so they are tried for about an hour. */
const MOST_MISSES = 10
/** How long until a job at Sarvam is looked at again. */
export const SOON = 5

const JOB = `job.id, job.kind, job.draft_id as "draftId", job.letter_id as "letterId", job.asked_by as "askedBy", job.language,
  job.external_id as "externalId", job.began_at is not null as "hasBegun", job.takes, job.starts, job.misses`
/** Expects the job's id and takes as $1 and $2. */
const STILL_MINE = `id = $1 and takes = $2 and status = 'running'`
/** Longer than any step takes, so whoever took it was interrupted. */
const STUCK = `(status = 'running' and started_at < now() - interval '30 minutes')`

/** Takes the next job that is due, of each person in turn. Two workers never take the same one, and each runs at most once per round. */
export async function takeLetterJob(db: DatabasePort, round: string): Promise<LetterJob | null> {
  const [job] = await db.query<LetterJob>(
    `with next as (
       select job.id, coalesce(draft.writer_id, job.asked_by) as person
         from letter_job job left join letter_draft draft on draft.id = job.draft_id
         ${lastServed('coalesce(draft.writer_id, job.asked_by)', 'letter')}
        where ((status in ('waiting', 'daily_limit') and wait_until <= clock_timestamp()) or ${STUCK})
          and (started_at is null or started_at < $1::timestamptz)
        order by ${WAITED_LONGEST}, wait_until, job.id limit 1 for update of job skip locked),
     ${noteServed('letter')}
     update letter_job job
        set status = 'running', started_at = clock_timestamp(), takes = takes + 1, misses = misses + 1,
            starts = starts + case when external_id is null then 1 else 0 end
       from next where job.id = next.id
     returning ${JOB}`,
    [round],
  )
  return job ?? null
}

const changeMine = async (db: DatabasePort, { id, takes }: LetterJob, change: string, ...params: unknown[]) =>
  (await db.query(`update letter_job set ${change} where ${STILL_MINE} returning 1`, [id, takes, ...params])).length > 0

/** From here on, nobody may start it again without knowing how this went. */
export const noteBeginning = (db: DatabasePort, job: LetterJob) => changeMine(db, job, 'began_at = now()')

/** False when the letter was sent or deleted meanwhile. */
export const noteStarted = (db: DatabasePort, job: LetterJob, externalId: string) =>
  changeMine(
    db,
    job,
    `external_id = $3, began_at = null, status = 'waiting', misses = 0,
     wait_until = now() + ${String(SOON)} * interval '1 second'`,
    externalId,
  )

/** Nothing went wrong. It just isn't done yet. */
export const lookLater = (db: DatabasePort, job: LetterJob, seconds: number) =>
  changeMine(db, job, `status = 'waiting', misses = 0, wait_until = now() + $3::int * interval '1 second'`, seconds)

/** Nothing went wrong. The recording is kept as it is, and this says why there is no text. */
export const leaveWithoutAi = (db: DatabasePort, job: LetterJob, why: WithoutAi) =>
  changeMine(db, job, 'status = $3', why)

/** Running out of money is not its fault, so it doesn't use up a start. */
export const waitForMoney = (db: DatabasePort, job: LetterJob) =>
  changeMine(
    db,
    job,
    `status = 'daily_limit', began_at = null, misses = 0, starts = starts - 1,
     wait_until = now() + interval '1 minute'`,
  )

/** Waits a minute longer each time. False when that was the last one. */
export async function tryAgain(db: DatabasePort, job: LetterJob): Promise<boolean> {
  if (job.externalId === null ? job.starts >= MOST_STARTS : job.misses >= MOST_MISSES) return false
  await changeMine(
    db,
    job,
    `status = 'waiting', began_at = null, wait_until = now() + $3::int * interval '1 minute'`,
    job.misses,
  )
  return true
}

/**
 * Lets go of what was started, if anything was. It waits to be started again when it may, and else has failed. False
 * when it isn't ours any more.
 */
export async function letGo(tx: DatabasePort, job: LetterJob, mayStartOver = false): Promise<boolean> {
  const next = mayStartOver && job.starts < MOST_STARTS ? 'waiting' : 'failed'
  const wasMine = await changeMine(
    tx,
    job,
    `status = $3, external_id = case when kind = 'forget' then external_id end, misses = 0, finished_at = case when $3 = 'failed' then now() end`,
    next,
  )
  if (wasMine) await addForgetting(tx, job)
  return wasMine
}

/** False when somebody else has taken it since, or nobody needs it any more. */
export async function finishLetterJob(tx: DatabasePort, { id, takes }: LetterJob): Promise<boolean> {
  return (await tx.query(`delete from letter_job where ${STILL_MINE} returning 1`, [id, takes])).length > 0
}

/** Sarvam would keep a recording for a week. */
export async function addForgetting(tx: DatabasePort, { kind, externalId }: LetterJob): Promise<void> {
  if (kind !== 'dictate' || externalId === null) return
  await tx.query(`insert into letter_job (kind, external_id) values ('forget', $1)`, [externalId])
}
