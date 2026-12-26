import type { PersonId } from '@anvaya/shared'
import { startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { inOrder } from './closed-files'

/** For an account that closes. What they reported stays reported, by nobody. */
export async function forgetSafetyOf(tx: DatabasePort, person: PersonId): Promise<void> {
  await tx.query('delete from block where $1 in (by_id, person_id)', [person])
  await tx.query('update report set by_id = null where by_id = $1', [person])
  await tx.query('delete from safety_check where person_id = $1', [person])
  // The name they gave a circle stays with it.
  await tx.query('update safety_check set author_id = null where author_id = $1 and circle_id is not null', [person])
  await tx.query('delete from safety_spending where person_id = $1', [person])
  // Last, as in a report.
  await tx.query(
    `update closed_file set by_id = nullif(by_id, $1), author_id = nullif(author_id, $1)
      where ${inOrder('$1 in (by_id, author_id)')}`,
    [person],
  )
}

/** Somebody who was here without a login turns out to have an account. Whoever blocked them meant the same person. */
export async function handOverSafety(tx: DatabasePort, before: PersonId, now: PersonId): Promise<void> {
  await tx.query('update safety_check set author_id = $2 where author_id = $1', [before, now])
  await tx.query(`update closed_file set author_id = $2 where ${inOrder('author_id = $1')}`, [before, now])
  const blockers = await tx.query<{ id: PersonId }>(
    `insert into block (by_id, person_id) select by_id, $2 from block where person_id = $1 and by_id <> $2
     on conflict do nothing returning by_id as id`,
    [before, now],
  )
  // All else that this account has written is hidden from them from now on.
  await startAnew(
    tx,
    blockers.map(({ id }) => id),
  )
}
