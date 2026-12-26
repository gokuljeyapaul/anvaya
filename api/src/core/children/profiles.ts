import type { Child, ChildId, CircleId, Input, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { peopleIn, peopleWhoSee, tellNew } from '../../access/sight'
import type { Seen } from '../../access/sight'
import { isParent, isParentOf } from '../../access/children-here'
import { holdCircles } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'

/** The circle only for a parent who is in it. */
const CHILD = `child.id, child.name, child.age_band as "ageBand", (
  select circle_id from circle_member place
   where place.circle_id = child.circle_id and place.person_id = $1 and place.removed_at is null) as "circleId"`

/** In all their circles together. Far more than any family needs, so that nobody can fill the database. */
const MOST = 12

/** A nickname and an age group, which only their own parents ever see. */
export function createChildProfiles(db: DatabasePort, now: () => Date) {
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
          'insert into child (circle_id, guardian_id, name, age_band) values ($1, $2, $3, $4) returning id',
          [circleId, guardianId, name, ageBand],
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
        if (before && before.name !== name) await tellNew(tx, await readersOf(tx, childId, now()))
        return one(parent, childId, tx)
      })
    },
  }
}

/** Whoever has the nickname on their screen: it stands on what was made for the child. */
async function readersOf(tx: DatabasePort, childId: ChildId, now: Date): Promise<PersonId[]> {
  const made = await tx.query<{ kind: 'post' | 'letter' | 'turn'; id: string }>(
    `select 'post' as kind, id from post where child_id = $1 union all select 'letter', id from letter where child_id = $1
     union all select 'turn', id from turn where child_id = $1`,
    [childId],
  )
  const readers = await peopleWhoSee(
    tx,
    made.map(({ kind, id }): Seen => (kind === 'letter' ? { kind, id, now } : { kind, id })),
  )
  const circles = await tx.query<{ id: CircleId }>(
    'select circle_id as id from child_circle where child_id = $1 union select circle_id from tag where of_child_id = $1',
    [childId],
  )
  const people = await peopleIn(
    tx,
    circles.map(({ id }) => id),
  )
  return [...readers, ...people]
}

/** Two at once wait for each other here, also in different circles, or both would get the last place. */
export async function hasRoom(tx: DatabasePort, guardianId: PersonId): Promise<boolean> {
  await tx.query('select 1 from person where id = $1 for no key update', [guardianId])
  return (
    (await tx.query('select 1 from guardian where person_id = $1 and agreed_at is not null', [guardianId])).length <
    MOST
  )
}
