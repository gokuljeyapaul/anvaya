import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import { isAllowedInAll, isUnanswered, KEEPS_PLACE } from '../../access/children-here'
import { peopleIn, startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { stopLettersFor } from '../letters'
import { unshareWhatIsFor } from '../sharing'
import { keepBackQuestionsFor } from '../stories'
import { nameNoChild } from '../tags'

interface Ending {
  childIds: ChildId[]
  circleId: CircleId
  now: Date
  /** Whether others could read that the child is there. If not, only those hear of it who lose something. */
  wasHere: boolean
}

/**
 * The one place for a child who isn't allowed in a circle any more. All that was made for them there goes at once. The
 * circle must be held first, and then the children.
 */
export async function endIn(tx: DatabasePort, { childIds, circleId, now, wasHere }: Ending) {
  // The nickname and the parents stand in lists, which nobody can be told to drop by name.
  if (wasHere) await startAnew(tx, await peopleIn(tx, [circleId]))
  await unshareWhatIsFor(tx, childIds, circleId)
  const readers = await stopLettersFor(tx, { childIds, circleId, now })
  if (wasHere) await startAnew(tx, readers)
  await keepBackQuestionsFor(tx, childIds, circleId)
  await nameNoChild(tx, { childIds, circleId })
}

/** Takes these yeses back, and all that goes with them. */
export async function takeBackYes(
  tx: DatabasePort,
  { childId, circleId, now }: { childId: ChildId; circleId: CircleId; now: Date },
  of: PersonId | 'all',
): Promise<void> {
  const wasAllowed = await isAllowedInAll(tx, childId, [circleId])
  const waited = await tx.query(`select 1 where ${isUnanswered('$1', '$2')}`, [childId, circleId])
  const whose = of === 'all' ? null : of
  await tx.query(
    'delete from child_circle where child_id = $1 and circle_id = $2 and has_answered and ($3::uuid is null or person_id = $3)',
    [childId, circleId, whose],
  )
  if (!(wasAllowed || waited.length > 0) || (await isAllowedInAll(tx, childId, [circleId]))) return
  await endIn(tx, { childIds: [childId], circleId, now, wasHere: wasAllowed })
  // Nobody has to answer any more: a no is enough. Only now, or what was hidden would count as seen until this moment.
  await tx.query('delete from child_circle where child_id = $1 and circle_id = $2 and not has_answered', [
    childId,
    circleId,
  ])
}

/** Once a parent has gone from somewhere: a child is in no circle without any of them. One that is closed for now waits. */
export async function endWithoutParents(tx: DatabasePort, childId: ChildId, now: Date): Promise<void> {
  const alone = await tx.query<{ id: CircleId }>(
    `select distinct circle_id as id from child_circle
      where child_id = $1 and not exists (
        select 1 from guardian join circle_member place on place.person_id = guardian.person_id
         where guardian.child_id = $1 and guardian.agreed_at is not null
           and place.circle_id = child_circle.circle_id and ${KEEPS_PLACE})
      order by 1`,
    [childId],
  )
  for (const { id } of alone) await takeBackYes(tx, { childId, circleId: id, now }, 'all')
}

/** The circle is one without children from now on. It must be held against any other change. */
export async function endAllIn(tx: DatabasePort, circleId: CircleId, now: Date): Promise<void> {
  const here = await tx.query<{ id: ChildId }>(
    `select id from child
      where id in (select child_id from child_circle where circle_id = $1
                   union select child_id from post join post_circle on post_id = post.id where circle_id = $1
                   union select child_id from letter where circle_id = $1
                   union select child_id from turn join thread on thread.id = thread_id where circle_id = $1
                   union select of_child_id from tag where circle_id = $1
                   union select tag_of_child_id from invitation where circle_id = $1)
      order by id for update`,
    [circleId],
  )
  if (here.length === 0) return
  await endIn(tx, { childIds: here.map(({ id }) => id), circleId, now, wasHere: true })
  await tx.query('delete from child_circle where circle_id = $1', [circleId])
}
