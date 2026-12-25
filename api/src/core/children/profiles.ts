import type { Child, ChildId, Input, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { holdCircles } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'

const CHILD = 'id, circle_id as "circleId", name, age_band as "ageBand"'

/** A nickname and an age group, which only their own adult ever sees. */
export function createChildProfiles(db: DatabasePort) {
  return {
    of: (guardianId: PersonId) =>
      db.query<Child>(`select ${CHILD} from child where guardian_id = $1 order by created_at, id`, [guardianId]),

    async one(childId: ChildId): Promise<Child | null> {
      const [child] = await db.query<Child>(`select ${CHILD} from child where id = $1`, [childId])
      return child ?? null
    },

    /** Null when they have just stopped being a core member. */
    create(guardianId: PersonId, { circleId, name, ageBand }: Input<'createChild'>): Promise<Child | null> {
      return db.transaction(async (tx) => {
        await holdCircles(tx, [circleId])
        if (!(await isStillCore(tx, guardianId, circleId))) return null
        const [child] = await tx.query<Child>(
          `insert into child (circle_id, guardian_id, name, age_band) values ($1, $2, $3, $4) returning ${CHILD}`,
          [circleId, guardianId, name, ageBand],
        )
        return child ?? null
      })
    },

    async update({ childId, name, ageBand }: Input<'updateChild'>): Promise<Child | null> {
      const [child] = await db.query<Child>(
        `update child set name = $2, age_band = $3 where id = $1 returning ${CHILD}`,
        [childId, name, ageBand],
      )
      return child ?? null
    },

    async remove(childId: ChildId): Promise<void> {
      await db.query('delete from child where id = $1', [childId])
    },
  }
}
