import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import { isParent } from '../../access/children-here'
import { peopleIn, startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { takeAway } from './taking'

/** Somebody has left this circle. Who they were there goes with them, and their name goes from the tags of others. */
export async function forgetTagsIn(tx: DatabasePort, circleId: CircleId, person: PersonId): Promise<void> {
  await takeAway(tx, { circleId, person })
  await tx.query('delete from tag where circle_id = $1 and person_id = $2 and is_suggestion', [circleId, person])
  const others = await tx.query(
    'update tag set of_person_id = null where circle_id = $1 and of_person_id = $2 returning 1',
    [circleId, person],
  )
  await tx.query('update invitation set tag_of_person_id = null where circle_id = $1 and tag_of_person_id = $2', [
    circleId,
    person,
  ])
  if (others.length > 0) await startAnew(tx, await peopleIn(tx, [circleId]))
}

/** For an account that closes. Whoever knew them has started anew by then. */
export async function forgetTagsOf(tx: DatabasePort, person: PersonId): Promise<void> {
  await tx.query('delete from tag where person_id = $1', [person])
  await tx.query('update tag set of_person_id = null where of_person_id = $1', [person])
  await tx.query('update invitation set tag_of_person_id = null where tag_of_person_id = $1', [person])
}

/**
 * These children aren't in this circle any more, so nobody names them there but their own parents about themselves. In a
 * circle without children, not even they do. Part of `endIn`, which starts everybody's screens anew.
 */
export async function nameNoChild(
  tx: DatabasePort,
  { childIds, circleId, isForEveryone }: { childIds: ChildId[]; circleId: CircleId; isForEveryone: boolean },
): Promise<void> {
  await tx.query(
    `update tag set of_child_id = null where circle_id = $1 and of_child_id = any($2::uuid[])
        and ($3::boolean or is_suggestion or not ${isParent('tag.of_child_id', 'tag.person_id')})`,
    [circleId, childIds, isForEveryone],
  )
  await tx.query(
    'update invitation set tag_of_child_id = null where circle_id = $1 and tag_of_child_id = any($2::uuid[])',
    [circleId, childIds],
  )
}
