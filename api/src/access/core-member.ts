import type { CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

/**
 * Asked again inside the change itself, because someone may have stopped being a core member since can() ran.
 * Until the transaction ends, nobody can take the role from them.
 */
export async function isStillCore(tx: DatabasePort, personId: PersonId, circleId: CircleId): Promise<boolean> {
  const rows = await tx.query(
    `select 1 from circle_member
      where circle_id = $1 and person_id = $2 and role = 'core' and removed_at is null for share`,
    [circleId, personId],
  )
  return rows.length > 0
}
