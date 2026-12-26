import type { DatabasePort } from '../integrations/ports'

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
