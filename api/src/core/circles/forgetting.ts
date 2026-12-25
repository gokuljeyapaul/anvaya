import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { forgetMediaOf } from '../media'
import type { Trash } from '../trash'

/**
 * Of these people, whoever has no login, is in no circle any more, and is in nobody's story or letter. Everybody else stays.
 * Anything that still points to them stops the whole change.
 */
export async function forgetUnneeded(
  tx: DatabasePort,
  trash: Pick<Trash, 'add'>,
  personIds: PersonId[],
): Promise<void> {
  const unneeded = await tx.query<{ id: PersonId }>(
    `select id from person
      where id = any($1::uuid[]) and login_id is null
        and not exists (select 1 from circle_member where person_id = person.id and removed_at is null)
        and not exists (select 1 from thread where person.id in (thread.asked_by, thread.teller_id))
        and not exists (select 1 from letter_delivery where person_id = person.id)
      order by id for update`,
    [personIds],
  )
  for (const { id } of unneeded) {
    await forgetMediaOf(tx, trash, id)
    await tx.query('delete from person where id = $1', [id])
  }
}
