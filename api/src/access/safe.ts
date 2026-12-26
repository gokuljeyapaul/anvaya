import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import type { Clock } from './seeing-posts'

/** Whatever others may see is looked at first. Each kind has a column of its own in `safety_check`. */
export type CheckedKind = 'post' | 'letter' | 'memory' | 'turn' | 'person' | 'circle' | 'thread' | 'tag' | 'invitation'

/** All as SQL: one thing, and who put it there. */
export interface Checked {
  kind: CheckedKind
  id: string
  author: string
}

/** Looked at and found fine, as SQL. Something that nobody has looked at isn't. */
export const isFine = ({ kind, id }: Pick<Checked, 'kind' | 'id'>) =>
  `exists (select 1 from safety_check looked where looked.${kind}_id = ${id} and looked.status = 'fine')`

const isClosed = (which: string) =>
  `exists (select 1 from safety_check closed where ${which} and closed.status in ('held', 'reported', 'for_admin', 'disputed'))`

/** Of what was said about one file, as SQL over `closed_file`, wherever each of the two saw it. */
export const isSaidByTwo = `(count(distinct coalesce(by_id::text, '')) filter (where state in ('suspected', 'unclear')) > 1)`
export const isClosedForGood = `(coalesce(bool_or(state = 'closed'), false) or ${isSaidByTwo})`

/** The picture of a person, which has no look of its own: whatever one report says of a file, as SQL over `media`. */
const isReportedFace = `exists (
  select 1 from person join closed_file said on said.print = media.print
   where person.picture_id = media.id and (said.state = 'unclear' or (said.state = 'suspected' and (said.author_id = person.id
      or exists (select 1 from circle_member member where member.person_id = person.id and member.removed_at is null
                                                      and member.circle_id = any(said.circle_ids))))))`

/**
 * Whether a picture or film is in something that was closed, or is closed wherever it is, as SQL over `media`. Then nobody opens it, its owner
 * included, whatever the reason. The picture of a person that others see beside a new name isn't closed: reports take it
 * away from there. Would only the worst ones stay closed for them, they'd know which it was.
 */
export const isClosedFile = `(media.kind not in ('voice', 'voice_sample') and (
  exists (select 1 from closed_file where closed_file.print = media.print having ${isClosedForGood})
  or ${isReportedFace}
  or ${isClosed('closed.post_id in (select post_id from post_media where media_id = media.id)')}
  or ${isClosed('closed.letter_id in (select letter_id from letter_media where media_id = media.id)')}
  or ${isClosed('closed.memory_id in (select memory_id from memory_thing where media_id = media.id)')}
  or ${isClosed(`closed.person_id in (
    select id from person where wanted_picture_id = media.id and picture_id is distinct from wanted_picture_id)`)}))`

/**
 * Others could see it once. Nothing that happens to it later takes that back: a letter that came has come. While it
 * waits, `opened_at` lies ahead.
 */
export const wasOpened = ({ kind, id }: Pick<Checked, 'kind' | 'id'>, by: Clock = 'now()') =>
  `exists (select 1 from safety_check looked where looked.${kind}_id = ${id} and looked.opened_at <= ${by})`

/** Others could see it, and nobody has said yet whether they still can. */
export const isLookedAtAgain = ({ kind, id }: Pick<Checked, 'kind' | 'id'>) =>
  `exists (select 1 from safety_check looked where looked.${kind}_id = ${id} and looked.opened_at <= now()
            and looked.status in ('checking', 'waiting', 'too_long'))`

/** They blocked whoever something is from, as SQL. */
export const isBlocked = (author: string, viewer: string) =>
  `exists (select 1 from block where block.by_id = ${viewer} and block.person_id = ${author})`

/** They reported it, or blocked whoever it is from. Nobody else is told, not even its author. */
export const isUnwanted = ({ kind, id, author }: Checked, viewer: string) => `(
  exists (select 1 from report join safety_check reported on reported.id = report.check_id
           where reported.${kind}_id = ${id} and report.by_id = ${viewer})
  or ${isBlocked(author, viewer)})`

/**
 * Whether something is safe to show to somebody, as SQL. The one definition: whoever says who may see a post, a letter,
 * a memory, a turn or an invitation asks it too, so that no list has to. Its author always sees their own.
 */
export const isSafeFor = (thing: Checked, viewer: string) =>
  // What a memory's owner reported or blocked is hidden from them alone. A gap for others would tell who did that.
  viewer === 'memory.owner_id' && thing.kind !== 'memory'
    ? `(${thing.author} = ${viewer} or ${isFine(thing)})`
    : `(${thing.author} = ${viewer} or (${isFine(thing)} and not ${isUnwanted(thing, viewer)}))`

/** Shared, but not there for them, as SQL. Nobody may tell them so. */
export const isHeldFrom = (thing: Checked, viewer: string) =>
  `(exists (select 1 from safety_check shared where shared.${thing.kind}_id = ${thing.id})
    and not ${isSafeFor(thing, viewer)})`

/** What only an admin can open keeps its status, but its author must not be able to tell it from the rest. */
const IS_DISPUTED = `exists (select 1 from admin_case where thing_id = mine.thing_id and content = mine.content
  and is_disputed and decision = 'waiting')`

/** Null unless they asked for it, so nobody learns from it that an admin looked for another reason. */
const ANSWERED = `(select case when disputes > 1 then 'twice' else 'once' end from admin_case
  where thing_id = mine.thing_id and content = mine.content and disputes > 0 and stands = 'closed' and not is_disputed)`

/**
 * What its author hears of it, as SQL over the thing. Null for anybody else, and once there is nothing to say. Once
 * others could see it they may have reported it, so from then on nobody says why it was closed, whoever closed it.
 */
export const checkFor = ({ kind, id }: Pick<Checked, 'kind' | 'id'>, viewer: string) => `(
  select jsonb_build_object(
           'status', case when mine.status = 'for_admin' and ${IS_DISPUTED} then 'disputed'
                          when mine.status in ('unsure', 'reported', 'for_admin') then 'held' else mine.status end,
           'about', case when mine.status in ('held', 'unsure', 'disputed') and coalesce(mine.opened_at > now(), true) and mine.about <> 'child_sexual'
                         then mine.about end,
           'help', mine.help) || jsonb_strip_nulls(jsonb_build_object('answered', case
             when mine.status in ('held', 'unsure', 'reported', 'for_admin') then ${ANSWERED} end))
    from safety_check mine
   where mine.${kind}_id = ${id} and mine.author_id = ${viewer} and (mine.status <> 'fine' or mine.help))`

/** The same for a post or a memory, which its author may also keep for themselves. */
export const sharedCheck = (table: 'post' | 'memory', viewer: string) => `(
  case when exists (select 1 from ${table}_circle where ${table}_id = ${table}.id)
    then ${checkFor({ kind: table, id: `${table}.id` }, viewer)} end)`

const gaveIt = (table: 'person' | 'circle', viewer: string) =>
  `exists (select 1 from safety_check mine where mine.${table}_id = ${table}.id and mine.author_id = ${viewer})`

/** A name as this person reads it: the one they gave, also while nobody else can read it yet. */
export const nameFor = (table: 'person' | 'circle', viewer: string) =>
  `coalesce(case when ${gaveIt(table, viewer)} then ${table}.wanted_name end, ${table}.name)`

const CITY = `case when person.city_name is not null
  then json_build_object('name', person.city_name, 'country', person.city_country) end`
/** Where they say they live, as they said it last, as SQL over `person`. Only they may read it, and what counts the days of a letter. */
export const OWN_CITY = `coalesce(person.wanted_city::json, ${CITY})`
export const cityFor = (viewer: string) => `case when ${gaveIt('person', viewer)} then ${OWN_CITY} else ${CITY} end`

/** Whether somebody may see the picture of a person who is in a circle with them, as SQL. Who that person is, is no secret. */
export const maySeePictureOf = (person: string, viewer: string) =>
  `not ${isUnwanted({ kind: 'person', id: person, author: person }, viewer)}`

export async function hasBlocked(db: DatabasePort, by: PersonId, person: PersonId): Promise<boolean> {
  return (await db.query('select 1 from block where by_id = $1 and person_id = $2', [by, person])).length > 0
}
