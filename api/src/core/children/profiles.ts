import { NOWHERE } from '@anvaya/shared'
import type { Child, ChildId, Input, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { tellNew } from '../../access/sight'
import { isAllowedIn, isParent, isParentOf } from '../../access/children-here'
import { holdCircles } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { whoHearsOfName } from './forgetting'

/**
 * The circle only for a parent who is in it. Pages from before there were second parents need one all the same, so then
 * it is the first other one where both are.
 */
const CHILD = `child.id, child.name, child.age_band as "ageBand", coalesce((
  select circle.id from circle_member place join circle on circle.id = place.circle_id
   where place.person_id = $1 and place.removed_at is null
     and (circle.id = child.circle_id or ${isAllowedIn('child.id', 'circle.id')})
   order by circle.id is distinct from child.circle_id, circle.created_at, circle.id limit 1), '${NOWHERE}') as "circleId"`

/** In all their circles together. Far more than any family needs, so that nobody can fill the database. */
const MOST = 12

/** A nickname and an age group, which only their own parents ever see. */
export function createChildProfiles(db: DatabasePort) {
  async function one(parent: PersonId, childId: ChildId, on: DatabasePort = db): Promise<Child | null> {
    const [child] = await on.query<Child>(
      `select ${CHILD} from child where id = $2 and ${isParent('child.id', '$1')}`,
      [parent, childId],
    )
    return child ?? null
  }

  return {
    of: (parent: PersonId) =>
      db.query<Child>(`select ${CHILD} from child where ${isParent('child.id', '$1')} order by created_at, id`, [
        parent,
      ]),

    one: (parent: PersonId, childId: ChildId) => one(parent, childId),

    /** Not found when they have just stopped being a core member. */
    create(
      guardianId: PersonId,
      { circleId, name, ageBand }: Input<'createChild'>,
    ): Promise<Child | 'not_found' | 'children_full'> {
      return db.transaction(async (tx) => {
        await holdCircles(tx, [circleId])
        if (!(await isStillCore(tx, guardianId, circleId))) return 'not_found'
        if (!(await hasRoom(tx, guardianId))) return 'children_full'
        const [made] = await tx.query<{ id: ChildId }>(
          'insert into child (circle_id, name, age_band) values ($1, $2, $3) returning id',
          [circleId, name, ageBand],
        )
        if (!made) throw new Error('An insert returned no child')
        // Whoever makes a profile says that they are the parent.
        await tx.query('insert into guardian (child_id, person_id, agreed_at) values ($1, $2, now())', [
          made.id,
          guardianId,
        ])
        return (await one(guardianId, made.id, tx)) ?? 'not_found'
      })
    },

    async update(parent: PersonId, { childId, name, ageBand }: Input<'updateChild'>): Promise<Child | null> {
      return db.transaction(async (tx) => {
        const [before] = await tx.query<{ name: string }>('select name from child where id = $1 for update', [childId])
        if (!(await isParentOf(tx, parent, childId))) return null
        await tx.query('update child set name = $2, age_band = $3 where id = $1', [childId, name, ageBand])
        if (before && before.name !== name) await tellNew(tx, await whoHearsOfName(tx, childId, parent))
        return one(parent, childId, tx)
      })
    },
  }
}

/** Two at once wait for each other here, also in different circles, or both would get the last place. */
export async function hasRoom(tx: DatabasePort, guardianId: PersonId): Promise<boolean> {
  await tx.query('select 1 from person where id = $1 for no key update', [guardianId])
  return (
    (await tx.query('select 1 from guardian where person_id = $1 and agreed_at is not null', [guardianId])).length <
    MOST
  )
}
