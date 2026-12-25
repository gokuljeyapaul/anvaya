import type { ThreadId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/**
 * Holds every thread of a gathering, for a change to more than one of them. After the circle, and always in the same
 * order, so two at once can't wait for each other.
 */
export const holdGathering = (tx: DatabasePort, threadId: ThreadId) =>
  tx.query<{ id: ThreadId }>(
    `select id from thread where gathering_id = (select gathering_id from thread where id = $1)
      order by id for update`,
    [threadId],
  )
