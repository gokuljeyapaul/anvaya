import { isOpenChildCase } from '../../access/decided'
import type { DatabasePort } from '../../integrations/ports'
import type { Case } from './case'
import type { Older } from './holds'

/**
 * One answer is for all that its author made of it before. Only the newest words were asked about, so only those can
 * open. The older ones stay closed, and what is kept of them stays too. What was asked about since goes on waiting.
 */
async function closeOlder(tx: DatabasePort, { id, what }: Case): Promise<Older[]> {
  return tx.query<Older>(
    `update admin_case set decision = 'closed', stands = 'closed', is_disputed = false, version = version + 1
      where thing_id = $1 and (opened_at, id) < (select opened_at, id from admin_case where id = $2) and ${isOpenChildCase()}
     returning content, child_case_id as "childCaseId"`,
    [what.id, id],
  )
}

/** A yes also ends each no that was given before this was asked. One given since stands, however often this is said. */
const endOlderNoes = (tx: DatabasePort, { id, what }: Case) =>
  tx.query(
    `update admin_case set said_no_at = null
      where thing_id = $1 and said_no_at < (select opened_at from admin_case where id = $2)`,
    [what.id, id],
  )

/**
 * When both are asked about the same words, a yes is first about the child alone. The order holds, and the case goes on
 * as one about that, until an admin decides it once more. Returns the older cases that this answers too.
 */
export async function answer(tx: DatabasePort, held: Case, decision: 'open' | 'closed'): Promise<Older[]> {
  await tx.query(
    `update admin_case set is_disputed = false,
            is_ordered = case when why = 'order' then $2 = 'closed' else is_ordered end,
            decision = case when why = 'child' and is_ordered then 'closed' else $2 end,
            stands = case when why = 'child' and is_ordered then 'closed' else $2 end,
            said_no_at = case when why <> 'child' then said_no_at when $2 = 'closed' then clock_timestamp() end,
            why = case when why = 'child' and is_ordered and $2 = 'open' then 'order' else why end
      where id = $1`,
    [held.id, decision],
  )
  if (held.why !== 'child') return []
  if (decision === 'open') await endOlderNoes(tx, held)
  return closeOlder(tx, held)
}
