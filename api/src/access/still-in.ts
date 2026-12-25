import type { CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

/** Whether someone is in all of these circles. Until the transaction ends, nobody can take them out. */
export async function isStillIn(tx: DatabasePort, personId: PersonId, circleIds: CircleId[]): Promise<boolean> {
  const rows = await tx.query(
    `select 1 from circle_member
      where person_id = $1 and circle_id = any($2::uuid[]) and removed_at is null
      order by circle_id for share`,
    [personId, circleIds],
  )
  return rows.length === new Set(circleIds).size
}
