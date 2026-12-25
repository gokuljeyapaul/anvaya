import type { CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/**
 * When an adult leaves, is taken out, stops being a core member, or closes their account. Nobody else has said that they
 * are the guardian, so nobody inherits the child. The shelf goes too, and a phone in the child's hand is signed out.
 */
export async function forgetChildrenOf(tx: DatabasePort, guardianId: PersonId, circleId?: CircleId): Promise<void> {
  await tx.query('delete from child where guardian_id = $1 and circle_id = coalesce($2::uuid, circle_id)', [
    guardianId,
    circleId ?? null,
  ])
}
