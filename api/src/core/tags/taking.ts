import type { CircleId, PersonId } from '@anvaya/shared'
import { IS_EMPTY } from '../../access/seeing-tags'
import { peopleIn, startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'

/** As SQL: somebody reported its words, an admin decided about them, or they were held. */
const IS_REMEMBERED = `(exists (select 1 from admin_case where thing_id = tag.id) or exists (
  select 1 from safety_check looked where looked.tag_id = tag.id and (looked.status <> 'fine' or looked.reporters <> '{}')))`

/**
 * What somebody says of themselves there goes, whoever takes it away. What was decided about its words has to outlast
 * that, or saying them again would undo it. So then an empty row stays, which nobody can read. `only` is SQL over `tag`.
 * False when there was nothing.
 */
export async function takeAway(
  tx: DatabasePort,
  { person, circleId }: { person: PersonId; circleId: CircleId },
  only = 'true',
): Promise<boolean> {
  const [tag] = await tx.query<{ id: string; isRead: boolean }>(
    `select id, (what is not null or words is not null) as "isRead" from tag
      where circle_id = $1 and person_id = $2 and not is_suggestion and not ${IS_EMPTY} and ${only} for update`,
    [circleId, person],
  )
  if (!tag) return false
  // Asked only once it is held, or what somebody has just said of it would be missed.
  const remembered = await tx.query(`select 1 from tag where id = $1 and ${IS_REMEMBERED}`, [tag.id])
  if (remembered.length > 0) await empty(tx, tag.id)
  else await tx.query('delete from tag where id = $1', [tag.id])
  // What nobody else could read goes unheard, or they would learn that it was held.
  await startAnew(tx, tag.isRead ? await peopleIn(tx, [circleId]) : [person])
  return true
}

/** Said again, its words are looked at again. What waits for an admin alone goes on waiting. */
async function empty(tx: DatabasePort, id: string): Promise<void> {
  await tx.query(
    'update tag set words = null, wanted_words = null, what = null, of_person_id = null, of_child_id = null where id = $1',
    [id],
  )
  await tx.query(
    `update safety_check set status = 'taken_back', pending = null where tag_id = $1 and status <> 'for_admin'`,
    [id],
  )
}

/** What was suggested to them, which nobody but they themselves could see. */
export const endSuggestion = (tx: DatabasePort, person: PersonId, circleId: CircleId) =>
  tx.query('delete from tag where circle_id = $1 and person_id = $2 and is_suggestion', [circleId, person])
