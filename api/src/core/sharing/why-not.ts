import type { CircleId, PersonId } from '@anvaya/shared'
import { isStillIn } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { isTakenOut } from '../safety'
import { hold } from './reading'
import type { Shared } from './waiting'

export type NotShared = 'invalid_request' | 'not_found' | 'taken_out'

/** Why this can't be shared with all of these circles. Until the transaction ends, neither they nor the thing can go. */
export async function whyNotShared(
  tx: DatabasePort,
  author: PersonId,
  thing: Shared,
  circleIds: CircleId[],
): Promise<NotShared | null> {
  if (!(await isStillIn(tx, author, circleIds))) return 'invalid_request'
  if (!(await hold(tx, thing))) return 'not_found'
  return (await isTakenOut(tx, thing, circleIds)) ? 'taken_out' : null
}
