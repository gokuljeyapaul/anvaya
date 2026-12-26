import type { CircleId, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { handOverCases } from '../admins'
import { handOverConsent, holdAiConsent } from '../consent'
import { handOverLetters } from '../letters'
import { handOverMedia } from '../media'
import { forgetWhatAiMadeOf } from '../readings'
import { handOverSafety } from '../safety'
import { handOverStories } from '../stories'
import { handOverTags } from '../tags'
import type { Trash } from '../trash'

/** Someone who was here without a login turns out to have an account. Everything becomes that account's. */
export async function replace(
  tx: DatabasePort,
  trash: Pick<Trash, 'add'>,
  circleId: CircleId,
  { before, now }: { before: PersonId; now: PersonId },
): Promise<void> {
  // Whoever is just writing to them is waited for, and nobody else begins.
  await tx.query('select 1 from circle_member where person_id = $1 for update', [before])
  await handOverStories(tx, before, now)
  await handOverLetters(tx, before, now)
  await handOverMedia(tx, before, now)
  await handOverSafety(tx, before, now)
  await handOverCases(tx, before, now)
  await handOverConsent(tx, before, now)
  await tx.query(
    `insert into call_name (circle_id, caller_id, person_id, name)
     select circle_id, caller_id, $3, name from call_name where circle_id = $1 and person_id = $2
     on conflict (circle_id, caller_id, person_id) do update set name = excluded.name`,
    [circleId, before, now],
  )
  await handOverCity(tx, before, now)
  await tx.query('update invitation set person_id = $2 where person_id = $1', [before, now])
  await handOverTags(tx, before, now)
  await tx.query('delete from person where id = $1', [before])
  // The account's own no counts for these stories too. Last, so that whoever was just asking for a reading is waited for.
  if (!(await holdAiConsent(tx, now))) await forgetWhatAiMadeOf(tx, trash, now)
}

/** What others said about where they live counts only while they have said nothing themselves. */
async function handOverCity(tx: DatabasePort, before: PersonId, now: PersonId): Promise<void> {
  await tx.query(
    `update person set city_name = said.city_name, city_country = said.city_country,
            time_zone = coalesce(person.time_zone, said.time_zone)
       from person said where said.id = $1 and person.id = $2 and person.city_name is null and person.wanted_city is null`,
    [before, now],
  )
}
