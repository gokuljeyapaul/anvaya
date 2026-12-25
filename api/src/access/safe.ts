import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

/** Whatever others may see is looked at first. Each kind has a column of its own in `safety_check`. */
export type CheckedKind = 'post' | 'letter' | 'memory' | 'turn' | 'person' | 'circle' | 'invitation'

/** All as SQL: one thing, and who put it there. */
export interface Checked {
  kind: CheckedKind
  id: string
  author: string
}

/** Looked at and found fine, as SQL. Something that nobody has looked at isn't. */
export const isFine = ({ kind, id }: Pick<Checked, 'kind' | 'id'>) =>
  `exists (select 1 from safety_check looked where looked.${kind}_id = ${id} and looked.status = 'fine')`

/** They reported it, or blocked whoever it is from. Nobody else is told, not even its author. */
const isUnwanted = ({ kind, id, author }: Checked, viewer: string) => `(
  exists (select 1 from report join safety_check reported on reported.id = report.check_id
           where reported.${kind}_id = ${id} and report.by_id = ${viewer})
  or exists (select 1 from block where block.by_id = ${viewer} and block.person_id = ${author}))`

/**
 * Whether something is safe to show to somebody, as SQL. The one definition: whoever says who may see a post, a letter,
 * a memory, a turn or an invitation asks it too, so that no list has to. Its author always sees their own.
 */
export const isSafeFor = (thing: Checked, viewer: string) =>
  `(${thing.author} = ${viewer} or (${isFine(thing)} and not ${isUnwanted(thing, viewer)}))`

/** Shared, but not there for them, as SQL. Nobody may tell them so. */
export const isHeldFrom = (thing: Checked, viewer: string) =>
  `(exists (select 1 from safety_check shared where shared.${thing.kind}_id = ${thing.id})
    and not ${isSafeFor(thing, viewer)})`

/** What its author hears of it, as SQL over the thing. Null for anybody else, and once there is nothing to say. */
export const checkFor = ({ kind, id }: Pick<Checked, 'kind' | 'id'>, viewer: string) => `(
  select json_build_object(
           'status', case when mine.status in ('unsure', 'reported') then 'held' else mine.status end,
           'about', case when mine.status in ('held', 'unsure', 'disputed') and mine.about <> 'child_sexual' then mine.about end,
           'help', mine.help)
    from safety_check mine
   where mine.${kind}_id = ${id} and mine.author_id = ${viewer} and (mine.status <> 'fine' or mine.help))`

/** The same for a post or a memory, which its author may also keep for themselves. */
export const sharedCheck = (table: 'post' | 'memory', viewer: string) => `(
  case when exists (select 1 from ${table}_circle where ${table}_id = ${table}.id)
    then ${checkFor({ kind: table, id: `${table}.id` }, viewer)} end)`

/** A name as this person reads it: the one they gave, also while nobody else can read it yet. */
export const nameFor = (table: 'person' | 'circle', viewer: string) => `coalesce(
  case when exists (select 1 from safety_check mine where mine.${table}_id = ${table}.id and mine.author_id = ${viewer})
    then ${table}.wanted_name end, ${table}.name)`

export async function hasBlocked(db: DatabasePort, by: PersonId, person: PersonId): Promise<boolean> {
  return (await db.query('select 1 from block where by_id = $1 and person_id = $2', [by, person])).length > 0
}
