import type { DatabasePort } from '../integrations/ports'
import { isNameKind } from './names'

/** As SQL over `admin_case`: somebody or a look says that it is about a child, and no admin has answered yet. */
export const isOpenChildCase = (row = 'admin_case') =>
  `(${row}.why = 'child' and ${row}.decision = 'waiting' and ${row}.stands is distinct from 'open')`

/** The same, but its author has changed it since, and there is a newer one about that. Only the newest is asked about. */
export const isOvertaken = `(${isOpenChildCase()} and exists (
  select 1 from admin_case newer where newer.thing_id = admin_case.thing_id and ${isOpenChildCase('newer')}
    and (newer.opened_at, newer.id) > (admin_case.opened_at, admin_case.id)))`

/**
 * While a child case about this thing waits, while a no to one stands, or while an order does, whatever it said
 * then, nothing opens it: no look, no report that is taken back, no other words, and no answer to another case. Whoever
 * writes 'fine' asks this first, and writes what it answers instead. The database asks again and refuses. With
 * 'for_admin' other words change nothing later either. A name would then be gone for good, unless there is an order.
 */
export async function closedForAdmins(tx: DatabasePort, thingId: string): Promise<'held' | 'for_admin' | null> {
  const [closed] = await tx.query<{ isForGood: boolean; waits: boolean }>(
    `select coalesce(bool_or(is_ordered or (not ${isNameKind('kind')}
              and (said_no_at is not null or (${isOpenChildCase()} and said_child <> '{}')))), false) as "isForGood",
            coalesce(bool_or(${isOpenChildCase()}), false) as waits
       from admin_case where thing_id = $1`,
    [thingId],
  )
  if (closed?.isForGood) return 'for_admin'
  return closed?.waits ? 'held' : null
}

/** Whether a no about a child stands, so that a yes to anything else would open nothing. */
export async function isAfterANo(tx: DatabasePort, thingId: string): Promise<boolean> {
  const noes = await tx.query(
    `select 1 from admin_case where thing_id = $1 and said_no_at is not null
        and kind not in ('person', 'circle', 'thread', 'tag') limit 1`,
    [thingId],
  )
  return noes.length > 0
}

/**
 * What an admin decided about a thing while it said exactly this. Null when nobody has. It holds also while the case
 * waits once more, until somebody closes it by saying that it is about a child.
 */
export async function decidedByAdmin(
  tx: DatabasePort,
  thingId: string,
  content: string,
): Promise<'open' | 'closed' | null> {
  const [found] = await tx.query<{ stands: 'open' | 'closed' | null }>(
    'select stands from admin_case where thing_id = $1 and content = $2',
    [thingId, content],
  )
  return found?.stands ?? null
}

/**
 * As SQL, of a report: it is about a picture or a recording among these, so it counts whatever the words beside it say,
 * and a yes to that file answers it. Any other report is about the words alone.
 */
export const isOfItsFiles = (paths: string) =>
  `(report.category in ('intimate', 'child_sexual') and report.paths && ${paths}::text[])`
