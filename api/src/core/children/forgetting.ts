import type { CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

/**
 * When an adult leaves, is taken out, or stops being a core member. Nobody else has said that they are the guardian, so
 * nobody inherits the child. The shelf goes too, and a phone in the child's hand is signed out.
 */
export async function forgetChildrenOf(tx: DatabasePort, guardianId: PersonId, circleId: CircleId): Promise<void> {
  await tx.query('delete from child where guardian_id = $1 and circle_id = $2', [guardianId, circleId])
}

/** When they close their account. After that, none of their phones is signed in as anybody. */
export async function forgetEveryChildOf(tx: DatabasePort, guardianId: PersonId): Promise<void> {
  await tx.query('delete from child where guardian_id = $1', [guardianId])
  await tx.query('delete from child_view where guardian_id = $1', [guardianId])
}
