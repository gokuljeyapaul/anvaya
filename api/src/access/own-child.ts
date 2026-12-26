import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { isAllowedInAll, isParentOf } from './children-here'
import { holdEveryPlaceIn, isStillIn } from './still-in'

/** Only a parent hears that a child isn't allowed somewhere. To anybody else there is no such child. */
export type NotForChild = 'not_found' | 'child_not_allowed_here'

interface For {
  forChildId: ChildId | null | undefined
  circleIds: CircleId[]
  /** For a letter: everybody in these circles stays there meanwhile. */
  holdsEveryone?: boolean
}

/**
 * Why this can't be made for that child in all of these circles. Null as well when it is for no child. Until the
 * transaction ends, neither the profile nor any yes to these circles can go.
 *
 * It comes before anything else in the change. It holds the circles first, also the one where the child's profile was
 * made, then the adult's places in them, and then the child. That is how a circle or an account closes, and how somebody
 * is taken out, so nobody waits for the other.
 */
export async function whyNotForChild(
  tx: DatabasePort,
  adult: PersonId,
  { forChildId, circleIds, holdsEveryone = false }: For,
): Promise<NotForChild | null> {
  const isForNobody = forChildId === null || forChildId === undefined
  const isTheirs = !isForNobody && (await isParentOf(tx, adult, forChildId))
  const home = isTheirs ? await homeOf(tx, forChildId) : []
  // Whether they are in all of these is for whoever asks to say.
  await isStillIn(tx, adult, [...circleIds, ...home])
  if (isForNobody) return null
  // Whoever leaves holds their place and then the children, so all the places come before the child here too.
  if (holdsEveryone) await holdEveryPlaceIn(tx, circleIds)
  // Nobody else waits for whatever is just happening to the child: that alone would say that there is one.
  if (!isTheirs || !(await holdChild(tx, adult, forChildId))) return 'not_found'
  return (await isAllowedInAll(tx, forChildId, circleIds)) ? null : 'child_not_allowed_here'
}

/** False when it is gone, or not theirs any more. */
export async function holdChild(tx: DatabasePort, adult: PersonId, childId: ChildId): Promise<boolean> {
  await tx.query('select 1 from child where id = $1 for key share', [childId])
  return isParentOf(tx, adult, childId)
}

async function homeOf(tx: DatabasePort, childId: ChildId): Promise<CircleId[]> {
  const homes = await tx.query<{ id: CircleId }>(
    'select circle_id as id from child where id = $1 and circle_id is not null',
    [childId],
  )
  return homes.map(({ id }) => id)
}
