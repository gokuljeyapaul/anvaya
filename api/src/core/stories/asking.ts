import type { Input, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { saidNotThem } from '../../access/knowing'
import { holdOwnChild } from '../../access/own-child'
import { hasBlocked } from '../../access/safe'
import { isStillIn } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { NotAsked } from './links'

/** Why they may not ask this, if so. Holds what it looked at, the child first, as wherever something is made for one. */
export async function whyNotAsk(
  tx: DatabasePort,
  asker: PersonId,
  { circleId, tellerId, withoutJoining, forChildId }: Omit<Input<'ask'>, 'question'>,
): Promise<NotAsked | null> {
  if (!(await holdOwnChild(tx, asker, { forChildId, circleIds: [circleId] }))) return 'not_found'
  if (!(await isStillIn(tx, asker, [circleId]))) return 'not_found'
  if (await saidNotThem(tx, { circleId, writer: asker, reader: tellerId })) return 'said_not_them'
  if (await hasBlocked(tx, asker, tellerId)) return 'you_blocked_them'
  return withoutJoining && !(await isStillCore(tx, asker, circleId)) ? 'not_found' : null
}
