import type { ThreadId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/**
 * Holds every thread of a gathering, for a change to more than one of them. After the circle, and always in the same
 * order, so two at once can't wait for each other. Gives back which they are.
 */
export async function holdGathering(tx: DatabasePort, threadId: ThreadId): Promise<ThreadId[]> {
  const find = (hold: '' | 'for update') =>
    tx.query<{ id: ThreadId }>(
      `select id from thread where gathering_id = (select gathering_id from thread where id = $1) order by id ${hold}`,
      [threadId],
    )
  const held = new Set((await find('for update')).map(({ id }) => id))
  const now = (await find('')).map(({ id }) => id)
  // Something was added or left while we waited.
  return now.every((id) => held.has(id)) ? now : holdGathering(tx, threadId)
}
