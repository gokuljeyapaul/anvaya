import type { GatheringId, ThreadId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/**
 * Comes after the circle and before any thread, wherever a thread is added to a gathering or more than one of them
 * changes. Threads alone can't be held in one order: a new one may come before those that somebody holds already, and
 * then two wait for each other. Closing a circle or an account needs none of this, because it holds the circle alone.
 */
export async function holdWholeGathering(tx: DatabasePort, gatheringId: GatheringId): Promise<void> {
  await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`gathering/${gatheringId}`])
}

/** Holds the gathering that this thread is in, and then every thread there. Gives back which they are. */
export async function holdGathering(tx: DatabasePort, threadId: ThreadId): Promise<ThreadId[]> {
  const find = async () =>
    (await tx.query<{ id: GatheringId }>('select gathering_id as id from thread where id = $1', [threadId]))[0]?.id
  let held: GatheringId | undefined
  // It may leave for another one while we wait. That one is always new, so nobody goes the other way round.
  for (let now = await find(); now !== held; now = await find()) {
    if (now) await holdWholeGathering(tx, now)
    held = now
  }
  if (!held) return []
  const threads = await tx.query<{ id: ThreadId }>(
    'select id from thread where gathering_id = $1 order by id for update',
    [held],
  )
  return threads.map(({ id }) => id)
}
