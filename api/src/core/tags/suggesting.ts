import type { CircleId, NewTag, PersonId } from '@anvaya/shared'
import { isAllowedIn } from '../../access/children-here'
import type { DatabasePort } from '../../integrations/ports'
import { partsOf } from './naming'

/** Kept with the invitation, which never shows it: it can be passed on. Its words are looked at with the invitation. */
export async function keepSuggestion(tx: DatabasePort, invitationId: string, tag: NewTag | undefined): Promise<void> {
  if (!tag) return
  await tx.query(
    `update invitation set tag_words = $2, tag_what = $3, tag_of_person_id = $4, tag_of_child_id = $5 where id = $1`,
    [invitationId, ...partsOf(tag)],
  )
}

/** Once they are in, they alone see it. It names only who is there now, and the circle must be held. */
export async function suggest(
  tx: DatabasePort,
  invitationId: string,
  { circleId, personId }: { circleId: CircleId; personId: PersonId },
): Promise<void> {
  await tx.query(
    `insert into tag (circle_id, person_id, is_suggestion, words, wanted_words, what, of_person_id, of_child_id)
     select $2, $3, true, tag_words, tag_words, tag_what,
            (select person_id from circle_member named
              where named.circle_id = $2 and named.person_id = tag_of_person_id and named.person_id <> $3 and removed_at is null),
            case when ${isAllowedIn('tag_of_child_id', '$2')} then tag_of_child_id end
       from invitation where id = $1 and num_nonnulls(tag_words, tag_what) > 0
     on conflict (circle_id, person_id, is_suggestion) do update
       set words = excluded.words, wanted_words = excluded.wanted_words, what = excluded.what,
           of_person_id = excluded.of_person_id, of_child_id = excluded.of_child_id`,
    [invitationId, circleId, personId],
  )
}

/** Somebody who was here without a login turns out to have an account. Whoever named them meant the same person. */
export async function handOverTags(tx: DatabasePort, before: PersonId, now: PersonId): Promise<void> {
  await tx.query('update tag set of_person_id = $2 where of_person_id = $1 and person_id <> $2', [before, now])
  await tx.query('update invitation set tag_of_person_id = $2 where tag_of_person_id = $1', [before, now])
}
