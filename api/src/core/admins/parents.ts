import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { parentsOf } from './case'

/**
 * Somebody has just said yes to being a parent. Every case about what was made for a child of theirs keeps that, so they
 * don't decide about it either once it is for no child any more. Cases are held last of all.
 */
export async function keepOutOfCases(tx: DatabasePort, person: PersonId): Promise<void> {
  const cases = await tx.query<{ id: string }>(
    `select id from admin_case where $1 in (${parentsOf('admin_case.thing_id')}) and not $1 = any(guardian_ids)
      order by id for update`,
    [person],
  )
  await tx.query('update admin_case set guardian_ids = array_append(guardian_ids, $1) where id = any($2::uuid[])', [
    person,
    cases.map(({ id }) => id),
  ])
}
