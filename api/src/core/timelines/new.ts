import type { CircleId, PersonId, SeenThing } from '@anvaya/shared'
import { maySeeLetter } from '../../access/seeing-letters'
import { maySeeMemory } from '../../access/seeing-memories'
import { isOpenIn, isPostOpenIn, maySeePost } from '../../access/seeing-posts'
import { holdEveryPlaceOf, mustStillBeHere } from '../../access/still-in'
import type { Param } from '../../access/viewer'
import type { DatabasePort } from '../../integrations/ports'

/**
 * What is new to somebody of posts, letters and memories: all of it is decided here, and nowhere else. Of what was said
 * in a conversation, the news decides. Owns: seen.
 */
type Kind = SeenThing['kind']
const MAKER = { post: 'author_id', letter: 'from_id', memory: 'owner_id' } as const
const KINDS = ['post', 'letter', 'memory'] as const

const maySee = (kind: Kind, viewer: Param, now: Param) =>
  ({
    post: maySeePost(viewer),
    letter: maySeeLetter(viewer, now),
    memory: maySeeMemory(viewer),
  })[kind]

const isThere = { post: isPostOpenIn, memory: isOpenIn }
/** Shared with a circle of theirs since they came there, as SQL. What is still to open there doesn't count yet. */
const cameSince = (kind: 'post' | 'memory', viewer: Param) => `exists (
  select 1 from ${kind}_circle at join circle_member mine on mine.circle_id = at.circle_id
   where at.${kind}_id = ${kind}.id and mine.person_id = ${viewer} and mine.removed_at is null
     and ${isThere[kind]('at')} and at.shared_at > mine.came_at)`
/** To them alone, however long it waited. Or to everyone, and it landed since then. */
const landedSince = (viewer: Param) => `(not letter.to_everyone or exists (
  select 1 from letter_delivery came join circle_member mine
      on mine.circle_id = letter.circle_id and mine.person_id = came.person_id
   where came.letter_id = letter.id and came.person_id = ${viewer} and came.lands_at > mine.came_at))`

/** As SQL over the table of its kind, for what they may see. The same wherever they see it. */
const isNew = (kind: Kind, viewer: Param) => `(${kind}.${MAKER[kind]} <> ${viewer}
  and ${kind === 'letter' ? landedSince(viewer) : cameSince(kind, viewer)}
  and not exists (select 1 from seen where seen.person_id = ${viewer} and seen.${kind}_id = ${kind}.id))`

/** Whether a row with a `kind` and an `id`, under this name, is new, as SQL. */
export const isNewEntry = (row: string, viewer: Param) => `case ${row}.kind
  ${KINDS.map((kind) => `when '${kind}' then exists (select 1 from ${kind} where ${kind}.id = ${row}.id and ${isNew(kind, viewer)})`).join('\n  ')}
  else false end`

/** The circles that have such a thing on their timeline. */
export async function circlesWithNewThings(db: DatabasePort, viewer: PersonId, now: Date): Promise<CircleId[]> {
  const shared = (kind: 'post' | 'memory') => `
    select at.circle_id from ${kind} join ${kind}_circle at on at.${kind}_id = ${kind}.id
     where ${isThere[kind]('at')} and ${isNew(kind, '$1')} and ${maySee(kind, '$1', '$2')}`
  const found = await db.query<{ id: CircleId }>(
    `select distinct circle_id as id from (
       ${shared('post')} union all ${shared('memory')} union all
       select letter.circle_id from letter
        where letter.to_everyone and ${isNew('letter', '$1')} and ${maySee('letter', '$1', '$2')}) things`,
    [viewer, now.toISOString()],
  )
  return found.map(({ id }) => id)
}

/** They have opened it. Only what they can see, and what is their own was never new. */
export function markSeen(
  db: DatabasePort,
  viewer: PersonId,
  { kind, id }: SeenThing,
  now: Date,
): Promise<'seen' | 'not_found'> {
  return db.transaction(async (tx) => {
    await holdEveryPlaceOf(tx, viewer)
    await mustStillBeHere(tx, viewer)
    const [thing] = await tx.query<{ isTheirs: boolean }>(
      `select ${kind}.${MAKER[kind]} = $1 as "isTheirs", $2::timestamptz as asked from ${kind}
        where ${kind}.id = $3 and ${maySee(kind, '$1', '$2')} for key share of ${kind}`,
      [viewer, now.toISOString(), id],
    )
    if (!thing) return 'not_found'
    if (thing.isTheirs) return 'seen'
    await tx.query(`insert into seen (person_id, ${kind}_id) values ($1, $2) on conflict do nothing`, [viewer, id])
    return 'seen'
  })
}

export async function forgetSeenBy(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query('delete from seen where person_id = $1', [personId])
}

/**
 * When somebody leaves a circle, or everybody because it closes. What is still shared with another circle of theirs
 * stays. By what is left and not by what was shared here, because that may have been taken back before.
 */
export async function forgetSeenIn(tx: DatabasePort, circleId: CircleId, personId: PersonId | null): Promise<void> {
  const isNowhereElse = (kind: 'post' | 'memory') => `(seen.${kind}_id is not null and not exists (
    select 1 from ${kind}_circle other join circle_member mine on mine.circle_id = other.circle_id
     where other.${kind}_id = seen.${kind}_id and other.circle_id <> $1
       and mine.person_id = seen.person_id and mine.removed_at is null))`
  await tx.query(
    `delete from seen
      where seen.person_id in (select person_id from circle_member where circle_id = $1 and person_id = coalesce($2, person_id))
        and (${isNowhereElse('post')} or ${isNowhereElse('memory')}
             or seen.letter_id in (select id from letter where circle_id = $1 and to_everyone))`,
    [circleId, personId],
  )
}
