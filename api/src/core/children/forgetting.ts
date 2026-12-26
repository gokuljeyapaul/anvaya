import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import { isOpenIn, SOON } from '../../access/seeing-posts'
import { startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'

/** The nickname goes from everything that was made for the child, wherever that stands, so everybody's screens start anew. */
export async function forgetChildren(tx: DatabasePort, which: { id: ChildId }[]): Promise<void> {
  const ids = which.map(({ id }) => id)
  if (ids.length === 0) return
  const readers = await tx.query<{ id: PersonId }>(
    `select guardian_id as id from child where id = any($1::uuid[])
     union select member.person_id from circle_member member
       join post_circle at on at.circle_id = member.circle_id join post on post.id = at.post_id
      where post.child_id = any($1::uuid[]) and member.removed_at is null and ${isOpenIn('at', SOON)}
     union select person_id from letter_delivery join letter on letter.id = letter_id
      where letter.child_id = any($1::uuid[]) and letter.opens_at <= ${SOON}
     union select watcher.id from turn join thread on thread.id = turn.thread_id
       join circle_member member on member.circle_id = thread.circle_id and member.removed_at is null
       join person watcher on watcher.id = member.person_id
      where turn.child_id = any($1::uuid[]) and ${mayHear('watcher.id', SOON)}`,
    [ids],
  )
  await startAnew(
    tx,
    readers.map(({ id }) => id),
  )
  await tx.query('delete from child where id = any($1::uuid[])', [ids])
}

/**
 * When an adult leaves, is taken out, or stops being a core member. Nobody else has said that they are the guardian, so
 * nobody inherits the child. The shelf goes too, and a phone in the child's hand is signed out.
 */
export async function forgetChildrenOf(tx: DatabasePort, guardianId: PersonId, circleId: CircleId): Promise<void> {
  const theirs = 'select id from child where guardian_id = $1 and circle_id = $2 order by id'
  await forgetChildren(tx, await tx.query<{ id: ChildId }>(theirs, [guardianId, circleId]))
}

/** When a circle closes. What was made for a child of there may stand in another. */
export async function forgetChildrenIn(tx: DatabasePort, circleId: CircleId): Promise<void> {
  await forgetChildren(tx, await tx.query<{ id: ChildId }>('select id from child where circle_id = $1', [circleId]))
}

/** When they close their account. After that, none of their phones is signed in as anybody. */
export async function forgetEveryChildOf(tx: DatabasePort, guardianId: PersonId): Promise<void> {
  await forgetChildren(
    tx,
    await tx.query<{ id: ChildId }>('select id from child where guardian_id = $1 order by id', [guardianId]),
  )
  await tx.query('delete from child_view where guardian_id = $1', [guardianId])
}
