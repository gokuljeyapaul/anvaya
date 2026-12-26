import type { CircleId, PersonId } from '@anvaya/shared'
import type { NotForChild } from '../../access/own-child'
import { isStillIn } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { isTakenOut } from '../safety'
import { holdItsChild, isStillFor } from './for-child'
import { hold } from './reading'
import type { Shared } from './waiting'

export type NotShared = NotForChild | 'invalid_request' | 'taken_out' | 'look_again'

/** Why this can't be shared with all of these circles. Until the transaction ends, neither they nor the thing can go. */
export async function whyNotShared(
  tx: DatabasePort,
  author: PersonId,
  thing: Shared,
  circleIds: CircleId[],
): Promise<NotShared | null> {
  const { childId, refused } = await holdItsChild(tx, author, thing, circleIds)
  if (!(await isStillIn(tx, author, circleIds))) return 'invalid_request'
  if (refused) return refused
  if (!(await hold(tx, thing))) return 'not_found'
  if (!(await isStillFor(tx, thing, childId))) return 'look_again'
  return (await isTakenOut(tx, thing, circleIds)) ? 'taken_out' : null
}
