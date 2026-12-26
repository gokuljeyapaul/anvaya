import type { Circle, Input, PersonId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import { peopleIn, startAnew, tellNew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { endAllIn } from '../children'
import type { Checking } from '../safety'
import { lockCircle } from './places'
import { findCircle } from './see-circle'

export interface ChangingNeeds {
  db: DatabasePort
  now: () => Date
  safety: Pick<Checking, 'mark' | 'settled'>
}

/** Its name, and whether children can be in it. For a core member. */
export function createChangeCircle({ db, now, safety }: ChangingNeeds) {
  /** Once it is one without children, all that is there for one goes, and nobody can let another in meanwhile. */
  async function keepOut(tx: DatabasePort, { circleId, withoutChildren }: Input<'changeCircle'>): Promise<void> {
    if (withoutChildren === undefined) return
    const changed = await tx.query(
      'update circle set without_children = $2 where id = $1 and without_children <> $2 returning 1',
      [circleId, withoutChildren],
    )
    if (changed.length === 0) return
    if (withoutChildren) {
      await endAllIn(tx, circleId, now())
      // Always, or it would say that there was something of a child that nobody had heard of.
      await startAnew(tx, await peopleIn(tx, [circleId]))
    }
    await tellNew(tx, await peopleIn(tx, [circleId]))
  }

  /** Null when they have stopped being one, or it has just been closed. */
  return async (actor: PersonId, input: Input<'changeCircle'>): Promise<Circle | null> => {
    const { circleId, name } = input
    const which = { kind: 'circle', id: circleId } as const
    const isChanged = await db.transaction(async (tx) => {
      await lockCircle(tx, circleId)
      if (!(await isStillCore(tx, actor, circleId))) return false
      await keepOut(tx, input)
      if (name === undefined) return true
      await tx.query('update circle set wanted_name = $2 where id = $1', [circleId, name])
      await safety.mark(tx, which, actor)
      return true
    })
    if (!isChanged) return null
    if (name !== undefined) await safety.settled(which)
    return findCircle(db, actor, circleId)
  }
}
