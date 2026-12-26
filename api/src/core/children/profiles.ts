import type { Child, ChildId, Input, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { peopleWhoSee, tellNew } from '../../access/sight'
import type { Seen } from '../../access/sight'
import { holdCircles } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { forgetChildren } from './forgetting'

const CHILD = 'id, circle_id as "circleId", name, age_band as "ageBand"'

/** In all their circles together. Far more than any family needs, so that nobody can fill the database. */
const MOST = 12

/** A nickname and an age group, which only their own adult ever sees. */
export function createChildProfiles(db: DatabasePort, now: () => Date) {
  async function one(childId: ChildId): Promise<Child | null> {
    const [child] = await db.query<Child>(`select ${CHILD} from child where id = $1`, [childId])
    return child ?? null
  }

  return {
    of: (guardianId: PersonId) =>
      db.query<Child>(`select ${CHILD} from child where guardian_id = $1 order by created_at, id`, [guardianId]),

    one,

    /** Not found when they have just stopped being a core member. */
    create(
      guardianId: PersonId,
      { circleId, name, ageBand }: Input<'createChild'>,
    ): Promise<Child | 'not_found' | 'children_full'> {
      return db.transaction(async (tx) => {
        await holdCircles(tx, [circleId])
        if (!(await isStillCore(tx, guardianId, circleId))) return 'not_found'
        if (!(await hasRoom(tx, guardianId))) return 'children_full'
        const [child] = await tx.query<Child>(
          `insert into child (circle_id, guardian_id, name, age_band) values ($1, $2, $3, $4) returning ${CHILD}`,
          [circleId, guardianId, name, ageBand],
        )
        if (!child) throw new Error('An insert returned no child')
        return child
      })
    },

    async update({ childId, name, ageBand }: Input<'updateChild'>): Promise<Child | null> {
      return db.transaction(async (tx) => {
        const [before] = await tx.query<{ name: string }>('select name from child where id = $1 for update', [childId])
        const [child] = await tx.query<Child>(
          `update child set name = $2, age_band = $3 where id = $1 returning ${CHILD}`,
          [childId, name, ageBand],
        )
        if (before && before.name !== name) await tellNew(tx, await readersOf(tx, childId, now()))
        return child ?? null
      })
    },

    /** What was posted or sent for them stays the adult's own. */
    async remove(childId: ChildId): Promise<void> {
      const child = await one(childId)
      if (!child) return
      await db.transaction(async (tx) => {
        // First, because a circle that closes takes its letters before the child, and this takes the child first.
        await holdCircles(tx, [child.circleId])
        await forgetChildren(tx, [child])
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
  return peopleWhoSee(
    tx,
    made.map(({ kind, id }): Seen => (kind === 'letter' ? { kind, id, now } : { kind, id })),
  )
}

/** Two at once wait for each other here, also in different circles, or both would get the last place. */
async function hasRoom(tx: DatabasePort, guardianId: PersonId): Promise<boolean> {
  await tx.query('select 1 from person where id = $1 for no key update', [guardianId])
  return (await tx.query('select 1 from child where guardian_id = $1', [guardianId])).length < MOST
}
