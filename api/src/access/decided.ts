import type { DatabasePort } from '../integrations/ports'

/** What an admin decided about a thing while it said exactly this. Null when nobody has. */
export async function decidedByAdmin(
  tx: DatabasePort,
  thingId: string,
  content: string,
): Promise<'open' | 'closed' | null> {
  const [found] = await tx.query<{ decision: 'open' | 'closed' }>(
    `select decision from admin_case where thing_id = $1 and content = $2 and decision <> 'waiting'`,
    [thingId, content],
  )
  return found?.decision ?? null
}
