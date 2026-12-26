import type { CircleId, MemoryId, PersonId, PostId } from '@anvaya/shared'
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

/** Until the transaction ends, nobody leaves these circles or is taken out. The circles must be held. */
export async function holdEveryPlaceIn(tx: DatabasePort, circleIds: CircleId[]): Promise<void> {
  await tx.query(
    `select 1 from circle_member where circle_id = any($1::uuid[]) and removed_at is null
      order by circle_id, person_id for share`,
    [circleIds],
  )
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
 * Holds every circle of theirs, and then their places in them, for a change to something that may be shared with any of
 * them. Those they have left count too: letters from there are still theirs.
 */
export async function holdEveryPlaceOf(tx: DatabasePort, personId: PersonId): Promise<void> {
  const circles = await tx.query<{ id: CircleId }>('select circle_id as id from circle_member where person_id = $1', [
    personId,
  ])
  await isStillIn(
    tx,
    personId,
    circles.map(({ id }) => id),
  )
}

/**
 * Whether this is shared with a circle its owner is no longer in. Then it can't be changed: whoever was taken out would
 * still put new words in front of the circle. They can take it out of there, or delete it. Their places must be held.
 */
export async function isLeftBehind(
  tx: DatabasePort,
  personId: PersonId,
  shared: { postId: PostId } | { memoryId: MemoryId },
): Promise<boolean> {
  const [table, id] = 'postId' in shared ? ['post_circle', shared.postId] : ['memory_circle', shared.memoryId]
  const left = await tx.query(
    `select 1 from ${table} shared where ${'postId' in shared ? 'post_id' : 'memory_id'} = $1 and not exists (
       select 1 from circle_member mine
        where mine.circle_id = shared.circle_id and mine.person_id = $2 and mine.removed_at is null)`,
    [id, personId],
  )
  return left.length > 0
}

/**
 * Comes before anything new is written for someone. Their account may have closed since the request came in, and leave a
 * row without a name. Until the transaction ends, it can't close.
 */
export async function mustStillBeHere(tx: DatabasePort, personId: PersonId): Promise<void> {
  const here = await tx.query('select 1 from person where id = $1 and name is not null for key share', [personId])
  if (here.length === 0) throw new AccountClosed()
}
