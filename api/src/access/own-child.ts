import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { isStillIn } from './still-in'

/**
 * Whether the child that something is made for is their own. True as well when it is for no child. Until the
 * transaction ends, the profile can't go.
 *
 * It comes before anything else in the change. It holds the circles first, also the one where the child's profile is,
 * then the adult's places in them, and then the child. That is how a circle or an account closes, and how somebody is
 * taken out, so nobody waits for the other.
 */
export async function holdOwnChild(
  tx: DatabasePort,
  adult: PersonId,
  { forChildId, circleIds }: { forChildId: ChildId | null | undefined; circleIds: CircleId[] },
): Promise<boolean> {
  const isForNobody = forChildId === null || forChildId === undefined
  const [home] = isForNobody ? [] : await ownChild(tx, adult, forChildId)
  // Whether they are in all of these is for whoever asks to say.
  await isStillIn(tx, adult, home ? [...circleIds, home.circleId] : circleIds)
  if (!home || isForNobody) return isForNobody
  return (await ownChild(tx, adult, forChildId, 'for key share')).length > 0
}

const ownChild = (tx: DatabasePort, adult: PersonId, childId: ChildId, hold = '') =>
  tx.query<{ circleId: CircleId }>(
    `select circle_id as "circleId" from child where id = $1 and guardian_id = $2 ${hold}`,
    [childId, adult],
  )
