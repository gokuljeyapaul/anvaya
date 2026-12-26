import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import { isAllowedInAll } from '../../access/children-here'
import { whyNotForChild } from '../../access/own-child'
import type { NotForChild } from '../../access/own-child'
import { whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import type { Shared } from './waiting'

/** Whom it is for. A memory is for nobody: it can be anywhere, and leaves out what is for a child where they aren't. */
async function childOf(tx: DatabasePort, { kind, id }: Shared): Promise<ChildId | null> {
  if (kind !== 'post') return null
  const [post] = await tx.query<{ childId: ChildId | null }>('select child_id as "childId" from post where id = $1', [
    id,
  ])
  return post?.childId ?? null
}

/** Comes before the post is held, as when it is written. Then `isStillFor` says whether that was the right child. */
export async function holdItsChild(
  tx: DatabasePort,
  author: PersonId,
  thing: Shared,
  circleIds: CircleId[],
): Promise<{ childId: ChildId | null; refused: NotForChild | null }> {
  const childId = await childOf(tx, thing)
  if (childId === null) return { childId, refused: null }
  return { childId, refused: await whyNotForChild(tx, author, { forChildId: childId, circleIds }) }
}

export const isStillFor = async (tx: DatabasePort, thing: Shared, childId: ChildId | null) =>
  (await childOf(tx, thing)) === childId

/** Whether a post can be for this child wherever it is shared now. Both must be held. */
export async function isAllowedWhereItIs(tx: DatabasePort, postId: string, childId: ChildId): Promise<boolean> {
  const circles = await tx.query<{ id: CircleId }>('select circle_id as id from post_circle where post_id = $1', [
    postId,
  ])
  return isAllowedInAll(
    tx,
    childId,
    circles.map(({ id }) => id),
  )
}

/** A child is no longer allowed there. What was posted for them stays its author's own, and in other circles. */
export async function unshareWhatIsFor(tx: DatabasePort, childIds: ChildId[], circleId: CircleId): Promise<void> {
  const posts = await tx.query<{ id: string }>(
    `select id from post where child_id = any($1::uuid[]) and id in (select post_id from post_circle where circle_id = $2)
      order by id for update`,
    [childIds, circleId],
  )
  if (posts.length === 0) return
  await whileWatched(
    tx,
    posts.map(({ id }) => ({ kind: 'post', id })),
    () =>
      tx.query('delete from post_circle where circle_id = $1 and post_id = any($2::uuid[])', [
        circleId,
        posts.map(({ id }) => id),
      ]),
  )
}
