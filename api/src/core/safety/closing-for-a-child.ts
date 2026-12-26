import { closedForAdmins } from '../../access/decided'
import type { DatabasePort } from '../../integrations/ports'
import { closeName } from './opening'
import type { Which } from './things'
import { watched } from './watched'

/**
 * A look that began before suspects a child in what this said then. Meanwhile it may have come to be open, with other
 * words or because a report was taken back. Then it closes now, as if the look had been quicker. The thing must be held.
 */
export async function closeForAChild(tx: DatabasePort, what: Which, now: Date): Promise<void> {
  const status = await closedForAdmins(tx, what.id)
  if (status === null) return
  await watched(tx, what, now, async () => {
    const closed = await tx.query(
      `update safety_check set status = $2, about = null, pending = null, closed_since = now()
        where ${what.kind}_id = $1 and status = 'fine' returning 1`,
      [what.id, status],
    )
    if (closed.length > 0) await closeName(tx, what)
  })
}
