import type { ActionsOn, CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { createCan } from './can'
import { isStillIn, mustStillBeHere } from './still-in'

/**
 * can() again, about a thread or a turn, inside the change itself. Somebody may have been taken out, or been told "Not
 * them", since it ran. Until the transaction ends, nobody can take them out, and neither the circle nor their account
 * can close. It comes before anything else in the change, because whatever is said there is held after the circle.
 */
export async function stillMay<T extends 'thread' | 'turn'>(
  tx: DatabasePort,
  personId: PersonId,
  action: ActionsOn[T],
  thing: { kind: T; id: string },
): Promise<boolean> {
  const homes = await tx.query<{ id: CircleId }>(
    `select circle_id as id from thread where id = $1 or id = (select thread_id from turn where id = $1)`,
    [thing.id],
  )
  const isIn = await isStillIn(
    tx,
    personId,
    homes.map(({ id }) => id),
  )
  await mustStillBeHere(tx, personId)
  if (homes.length === 0 || !isIn) return false
  return createCan(tx)({ kind: 'member', personId }, action, thing)
}
