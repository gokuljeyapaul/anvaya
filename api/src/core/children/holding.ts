import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import { mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'

/** Somebody said yes to another circle before the child was held. Nothing has changed yet. */
class AnotherCircle extends Error {
  override readonly name = 'AnotherCircle'
}

const MOST_TRIES = 5

export interface Held {
  childId: ChildId
  /** Whoever changes something. */
  person: PersonId
}

/**
 * A change to who looks after a child, or to where the child is allowed. It holds every circle that this may be about,
 * then whoever changes it, and then the child, so nobody who makes something for the child, leaves or closes anything
 * waits for it the other way round. `more` finds other circles that have to stay as they are.
 */
export async function changeChild<T>(
  db: DatabasePort,
  { childId, person }: Held,
  more: (tx: DatabasePort) => Promise<CircleId[]>,
  change: (tx: DatabasePort) => Promise<T>,
  tries = 1,
): Promise<T> {
  try {
    return await db.transaction(async (tx) => {
      const circles = [...(await circlesOf(tx, childId)), ...(await more(tx))]
      await tx.query('select 1 from circle where id = any($1::uuid[]) order by id for share', [circles])
      await mustStillBeHere(tx, person)
      // So that nobody gets one child too many by two answers at once.
      await tx.query('select 1 from person where id = $1 for no key update', [person])
      await tx.query('select 1 from child where id = $1 for update', [childId])
      const now = await circlesOf(tx, childId)
      if (now.some((id) => !circles.includes(id))) throw new AnotherCircle()
      return change(tx)
    })
  } catch (error) {
    if (!(error instanceof AnotherCircle) || tries === MOST_TRIES) throw error
    return changeChild(db, { childId, person }, more, change, tries + 1)
  }
}

async function circlesOf(tx: DatabasePort, childId: ChildId): Promise<CircleId[]> {
  const circles = await tx.query<{ id: CircleId }>(
    `select circle_id as id from child_circle where child_id = $1
     union select circle_id from child where id = $1 and circle_id is not null`,
    [childId],
  )
  return circles.map(({ id }) => id)
}
