import type { ChildId, CircleId, ThreadId, TurnId } from '@anvaya/shared'
import { whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { endLinksOf } from './links'

/**
 * A child is no longer allowed in this circle. Whoever asked something for them there keeps the question, and nobody else
 * sees it any more, nor opens it with a link. What was answered is somebody else's story, and stays.
 */
export async function keepBackQuestionsFor(tx: DatabasePort, childIds: ChildId[], circleId: CircleId): Promise<void> {
  const threads = await tx.query<{ id: ThreadId }>(
    `select id from thread where circle_id = $2 and id in (
       select thread_id from turn where kind = 'question' and child_id = any($1::uuid[]) and not is_kept_back)
      order by id for no key update`,
    [childIds, circleId],
  )
  if (threads.length === 0) return
  const threadIds = threads.map(({ id }) => id)
  const which = `kind = 'question' and child_id = any($1::uuid[]) and thread_id = any($2::uuid[])`
  const questions = await tx.query<{ id: TurnId }>(`select id from turn where ${which} order by id for update`, [
    childIds,
    threadIds,
  ])
  await whileWatched(
    tx,
    questions.map(({ id }) => ({ kind: 'turn', id })),
    () => tx.query(`update turn set is_kept_back = true where ${which}`, [childIds, threadIds]),
  )
  for (const id of threadIds) await endLinksOf(tx, id)
}
