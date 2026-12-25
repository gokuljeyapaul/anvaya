import type { CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

/** Their account closed while they were asking for something. They are signed out by now, and nothing went wrong. */
export class AccountClosed extends Error {
  constructor() {
    super('The account closed meanwhile')
    this.name = 'AccountClosed'
  }
}

/**
 * Comes first in every change that adds something to a circle. Until it ends, nobody can close the circle, and whoever
 * is closing it is waited for.
 */
export async function holdCircles(tx: DatabasePort, circleIds: CircleId[]): Promise<void> {
  await tx.query('select 1 from circle where id = any($1::uuid[]) order by id for key share', [circleIds])
}

/** Whether someone is in all of these circles. Until the transaction ends, nobody can take them out. */
export async function isStillIn(tx: DatabasePort, personId: PersonId, circleIds: CircleId[]): Promise<boolean> {
  await holdCircles(tx, circleIds)
  const rows = await tx.query(
    `select 1 from circle_member
      where person_id = $1 and circle_id = any($2::uuid[]) and removed_at is null
      order by circle_id for share`,
    [personId, circleIds],
  )
  return rows.length === new Set(circleIds).size
}

/**
 * Comes before anything new is written for someone. Their account may have closed since the request came in, and leave a
 * row without a name. Until the transaction ends, it can't close.
 */
export async function mustStillBeHere(tx: DatabasePort, personId: PersonId): Promise<void> {
  const here = await tx.query('select 1 from person where id = $1 and name is not null for key share', [personId])
  if (here.length === 0) throw new AccountClosed()
}
