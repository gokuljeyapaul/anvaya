import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import type { Viewer } from './viewer'

/** Whether somebody looks after a child, as SQL. The one definition. Whoever was only asked doesn't. */
export const isParent = (child: string, person: string) => `exists (
  select 1 from guardian mine where mine.child_id = ${child} and mine.person_id = ${person} and mine.agreed_at is not null)`

/**
 * Whether a child is allowed in a circle, as SQL. The one definition: every parent has said yes to it. One who was only
 * asked doesn't count yet.
 */
export const isAllowedIn = (child: string, circle: string) => `(
  exists (select 1 from guardian allowed where allowed.child_id = ${child} and allowed.agreed_at is not null)
  and not exists (
    select 1 from guardian missing
     where missing.child_id = ${child} and missing.agreed_at is not null and not exists (
       select 1 from child_circle yes
        where yes.child_id = missing.child_id and yes.person_id = missing.person_id and yes.circle_id = ${circle}
          and yes.has_answered)))`

/**
 * As SQL: somebody became a parent of this child while an admin had closed the circle, and hasn't answered for it yet.
 * What was made for the child there is hidden from all but its author, and is there again with their yes.
 */
export const isUnanswered = (child: string, circle: string) => `exists (
  select 1 from child_circle unsaid
   where unsaid.child_id = ${child} and unsaid.circle_id = ${circle} and not unsaid.has_answered)`

/** Whether a parent of the child is in the circle now, as SQL. Without one, the child isn't there either. */
export const hasParentIn = (child: string, circle: string) => `exists (
  select 1 from guardian here join circle_member place on place.person_id = here.person_id
   where here.child_id = ${child} and here.agreed_at is not null
     and place.circle_id = ${circle} and place.removed_at is null)`

/** Whether they are in it, or come back to it once it opens again, as SQL over `place`. Nothing may end meanwhile. */
export const KEEPS_PLACE = `(place.removed_at is null
  or place.removed_at = (select shut_at from circle where circle.id = place.circle_id))`

/**
 * As SQL over `guardian`, for somebody who was asked: whether they hear of it. Not from somebody they blocked, nor once
 * the two are in no circle together, nor from whoever is no parent any more.
 */
export const IS_HEARD = `guardian.agreed_at is null
  and not exists (select 1 from block where block.by_id = guardian.person_id and block.person_id = guardian.asked_by)
  and exists (select 1 from guardian asker
               where asker.child_id = guardian.child_id and asker.person_id = guardian.asked_by and asker.agreed_at is not null)
  and exists (select 1 from circle_member mine join circle_member theirs on theirs.circle_id = mine.circle_id
               where mine.person_id = guardian.person_id and theirs.person_id = guardian.asked_by
                 and mine.removed_at is null and theirs.removed_at is null)`

/**
 * Whether somebody reads a child's nickname on a question they can hear, as SQL over `turn`. The two who talk always did.
 * The others do where the child is allowed.
 */
export const mayReadNameOnTurn = (viewer: Viewer | 'null') => `(select ${viewer}::uuid is null
    or ${viewer} in (asked.asked_by, asked.teller_id) or ${isAllowedIn('turn.child_id', 'asked.circle_id')}
  from thread asked where asked.id = turn.thread_id)`

export async function isParentOf(db: DatabasePort, person: PersonId, childId: ChildId): Promise<boolean> {
  return (await db.query(`select 1 where ${isParent('$1', '$2')}`, [childId, person])).length > 0
}

/** Whether the child is allowed in all of these. The child must be held, or it is true only for this moment. */
export async function isAllowedInAll(db: DatabasePort, childId: ChildId, circleIds: CircleId[]): Promise<boolean> {
  const refused = await db.query(
    `select 1 from unnest($2::uuid[]) as wanted (id) where not ${isAllowedIn('$1', 'wanted.id')} limit 1`,
    [childId, circleIds],
  )
  return refused.length === 0
}

export async function isWithoutChildren(db: DatabasePort, circleId: CircleId): Promise<boolean> {
  return (await db.query('select 1 from circle where id = $1 and without_children', [circleId])).length > 0
}

export async function allowedCircles(db: DatabasePort, childId: ChildId): Promise<CircleId[]> {
  const circles = await db.query<{ id: CircleId }>(
    `select distinct circle_id as id from child_circle
      where child_id = $1 and ${isAllowedIn('$1', 'child_circle.circle_id')} order by 1`,
    [childId],
  )
  return circles.map(({ id }) => id)
}
