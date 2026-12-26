import type { CircleId, PersonId } from '@anvaya/shared'
import { holdCircles, mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'

/**
 * Puts these on top of their Home, in this order, and no others. All of their places are held first, in the same order
 * each time, so that two phones can't leave a mix of the two. Not found when they aren't in one of them.
 */
export function pin(db: DatabasePort, personId: PersonId, circleIds: CircleId[]): Promise<'pinned' | 'not_found'> {
  return db.transaction(async (tx) => {
    const theirs = await tx.query<{ id: CircleId }>(
      'select circle_id as id from circle_member where person_id = $1 and removed_at is null',
      [personId],
    )
    const all = theirs.map(({ id }) => id)
    await holdCircles(tx, all)
    const held = await tx.query<{ id: CircleId }>(
      `select circle_id as id from circle_member
        where person_id = $1 and circle_id = any($2::uuid[]) and removed_at is null
        order by circle_id for no key update`,
      [personId, all],
    )
    await mustStillBeHere(tx, personId)
    const isTheirs = new Set(held.map(({ id }) => id))
    if (!circleIds.every((id) => isTheirs.has(id))) return 'not_found'
    await tx.query(
      `update circle_member set pin = array_position($2::uuid[], circle_id)
        where person_id = $1 and removed_at is null and pin is distinct from array_position($2::uuid[], circle_id)`,
      [personId, circleIds],
    )
    return 'pinned'
  })
}

/** Which place each has, counted without the holes that others left when they went. */
export async function pinnedBy(db: DatabasePort, personId: PersonId): Promise<Map<CircleId, number>> {
  const pinned = await db.query<{ id: CircleId }>(
    'select circle_id as id from circle_member where person_id = $1 and removed_at is null and pin is not null order by pin',
    [personId],
  )
  return new Map(pinned.map(({ id }, at) => [id, at + 1]))
}
