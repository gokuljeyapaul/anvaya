import type { Input, PersonId, ThreadId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { isWaiting } from '../../access/hearing'
import { saidNotThem } from '../../access/knowing'
import { whyNotForChild } from '../../access/own-child'
import { hasBlocked, wasOpened } from '../../access/safe'
import { isStillIn } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { NotAsked } from './links'

/** Why they may not ask this, if so. Holds what it looked at, the child first, as wherever something is made for one. */
export async function whyNotAsk(
  tx: DatabasePort,
  asker: PersonId,
  { circleId, tellerId, withoutJoining, forChildId }: Omit<Input<'ask'>, 'question'>,
): Promise<NotAsked | null> {
  const notForChild = await whyNotForChild(tx, asker, { forChildId, circleIds: [circleId] })
  if (notForChild) return notForChild
  if (!(await isStillIn(tx, asker, [circleId]))) return 'not_found'
  if (await saidNotThem(tx, { circleId, writer: asker, reader: tellerId })) return 'said_not_them'
  if (await hasBlocked(tx, asker, tellerId)) return 'you_blocked_them'
  return withoutJoining && !(await isStillCore(tx, asker, circleId)) ? 'not_found' : null
}

/** Whether their own question or story here has never been open to the other, or still waits. */
export const isFirstHeld = async (tx: DatabasePort, threadId: ThreadId, author: PersonId) =>
  (
    await tx.query(
      `select 1 from turn where thread_id = $1 and author_id = $2 and kind <> 'reply'
        and (not ${wasOpened({ kind: 'turn', id: 'turn.id' })} or ${isWaiting('turn')})`,
      [threadId, author],
    )
  ).length > 0
