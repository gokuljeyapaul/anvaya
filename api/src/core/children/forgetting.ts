import type { ChildId, CircleId, PersonId } from '@anvaya/shared'
import { peopleWhoSee, startAnew } from '../../access/sight'
import type { Seen } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'

/** What was made for these children, wherever that stands. */
async function madeFor(tx: DatabasePort, children: ChildId[]): Promise<Seen[]> {
  return tx.query<Seen>(
    ['post', 'letter', 'turn']
      .map((kind) => `select '${kind}' as kind, id from ${kind} where child_id = any($1::uuid[])`)
      .join(' union all '),
    [children],
  )
}

/** Whoever has the nickname of a child on their screen. */
export const readersOf = async (tx: DatabasePort, child: ChildId): Promise<PersonId[]> =>
  peopleWhoSee(tx, await madeFor(tx, [child]))

/** The nickname goes from everything that was made for the child, so the screens of whoever saw it there start anew. */
export async function forgetChildren(tx: DatabasePort, which: { id: ChildId }[]): Promise<void> {
  const ids = which.map(({ id }) => id)
  if (ids.length === 0) return
  const made = await madeFor(tx, ids)
  const adults = await tx.query<{ id: PersonId }>(
    'with gone as (delete from child where id = any($1::uuid[]) returning guardian_id) select distinct guardian_id as id from gone',
    [ids],
  )
  // Only now, so that nothing opens with the nickname after we looked.
  await startAnew(tx, [...adults.map(({ id }) => id), ...(await peopleWhoSee(tx, made))])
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
