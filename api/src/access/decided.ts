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

/** Unless an admin closed a file that is in it afterwards, because of something else that holds it. */
export async function isLetThrough(tx: DatabasePort, thingId: string, content: string, paths: string[]) {
  if ((await decidedByAdmin(tx, thingId, content)) !== 'open') return false
  const closedLater = await tx.query(
    `select 1 from media join closed_file using (print) join admin_case other on other.thing_id = because_of
      where media.path = any($3::text[]) and state = 'closed' and because_of <> $1 and other.decision = 'closed'
        and said_at > (select max(at) from admin_record join admin_case on admin_case.id = case_id
                        where thing_id = $1 and content = $2 and did = 'let_through')`,
    [thingId, content, paths],
  )
  return closedLater.length === 0
}
