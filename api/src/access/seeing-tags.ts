import type { CircleId, MyTag, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { isUnanswered } from './children-here'
import { checkFor, isBlocked, isUnwanted, nameFor } from './safe'
import type { Param } from './viewer'

const whose = (viewer: Param) => `case
  when tag.of_person_id is not null then (
    select jsonb_build_object('kind', 'member', 'id', person.id, 'name', ${nameFor('person', viewer)})
      from person where person.id = tag.of_person_id)
  when tag.of_child_id is not null and not ${isUnanswered('tag.of_child_id', 'tag.circle_id')} then (
    select jsonb_build_object('kind', 'child', 'id', child.id, 'name', child.name) from child where child.id = tag.of_child_id)
  end`

const CHECK = checkFor({ kind: 'tag', id: 'tag.id' }, 'tag.person_id')

/** As SQL over `tag`: it was taken away, and only what was decided about its words is still known. */
export const IS_EMPTY = '(tag.what is null and tag.wanted_words is null)'

/**
 * A tag as somebody in its circle reads it, as SQL over `tag`. The person themselves reads what they said last, and the
 * others the words that were looked at. Whoever reported words reads what isn't words all the same. Null when there is
 * nothing for them to read.
 */
export const tagFor = (viewer: Param) => `case
  when ${IS_EMPTY} or tag.person_id <> ${viewer} and (tag.is_suggestion
    or ${isBlocked('tag.person_id', viewer)}) then null
  when tag.what is not null then jsonb_build_object('id', tag.id, 'of', ${whose(viewer)}, 'what', tag.what)
  when tag.person_id = ${viewer} and not tag.is_suggestion then
    jsonb_strip_nulls(jsonb_build_object('id', tag.id, 'words', tag.wanted_words))
    || case when ${CHECK} is null then '{}'::jsonb else jsonb_build_object('check', ${CHECK}) end
  when ${isUnwanted({ kind: 'tag', id: 'tag.id', author: 'tag.person_id' }, viewer)} then null
  when tag.words is not null then jsonb_build_object('id', tag.id, 'words', tag.words) end`

/** One's own in one circle, and what was suggested. */
export async function readMyTag(db: DatabasePort, person: PersonId, circleId: CircleId): Promise<MyTag> {
  const rows = await db.query<{ isSuggestion: boolean; tag: MyTag['tag'] }>(
    `select tag.is_suggestion as "isSuggestion", ${tagFor('$1')} as tag from tag where person_id = $1 and circle_id = $2`,
    [person, circleId],
  )
  const one = (isSuggestion: boolean) => rows.find((row) => row.isSuggestion === isSuggestion)?.tag ?? null
  return { me: person, tag: one(false), suggested: one(true) }
}

/** Whether somebody reads words of another there, as they are looked at and reported. */
export async function readsWords(db: DatabasePort, viewer: PersonId, tagId: string): Promise<boolean> {
  const read = await db.query(
    `select 1 from tag join circle_member mine
         on mine.circle_id = tag.circle_id and mine.person_id = $1 and mine.removed_at is null
      where tag.id = $2 and tag.person_id <> $1 and tag.words is not null and ${tagFor('$1')} is not null`,
    [viewer, tagId],
  )
  return read.length > 0
}
