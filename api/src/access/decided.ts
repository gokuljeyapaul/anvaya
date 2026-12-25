import type { DatabasePort } from '../integrations/ports'

/**
 * What an admin decided about a thing while it said exactly this. Null when nobody has. What was let through stays so
 * while it waits once more.
 */
export async function decidedByAdmin(
  tx: DatabasePort,
  thingId: string,
  content: string,
): Promise<'open' | 'closed' | null> {
  const [found] = await tx.query<{ decision: 'open' | 'closed' }>(
    `select case when stays_open then 'open' else decision end as decision
       from admin_case where thing_id = $1 and content = $2 and (stays_open or decision <> 'waiting')`,
    [thingId, content],
  )
  return found?.decision ?? null
}
