import { isParent, isUnanswered } from './children-here'
import { isOpenBetween } from './knowing'
import { isFine, isSafeFor } from './safe'
import type { Clock } from './seeing-posts'
import type { Viewer } from './viewer'

/**
 * Whether someone is one of the two people talking, as SQL over `thread`, and may take part as that. The one definition.
 */
export function isTalking(viewer: Viewer): string {
  const other = `case when thread.asked_by = ${viewer} then thread.teller_id else thread.asked_by end`
  return `(${viewer} in (thread.asked_by, thread.teller_id)
    and ${isOpenBetween({ circle: 'thread.circle_id', viewer, other: `(${other})` })})`
}

/** What someone said in a thread they started is always theirs, whatever the other has said about them. */
export function isTheirOwn(viewer: Viewer): string {
  return `(thread.asked_by = ${viewer} and turn.author_id = ${viewer})`
}

/**
 * Whether a question for a child still waits, as SQL over a turn under this name. Then only whoever asked it knows of it.
 * Only the database's clock says when it is over.
 */
export const isWaiting = (turn: string, by: Clock = 'now()') =>
  `(${turn}.opens_at is not null and ${turn}.opens_at > ${by})`

/**
 * Whether the question isn't there for whoever was asked, as SQL over `thread`: it still waits, or it was for a child who
 * was kept out since or waits for a parent's yes. A parent of that child may still answer. What they told before stays
 * theirs, and they can go on from there.
 */
export const isKeptFrom = (teller: Viewer, by?: Clock) => `exists (
  select 1 from turn asked where asked.thread_id = thread.id and (${isWaiting('asked', by)}
    or ((asked.is_kept_back or ${isUnanswered('asked.child_id', 'thread.circle_id')})
      and not ${isParent('asked.child_id', teller)}
      and not exists (select 1 from turn told where told.thread_id = thread.id and told.kind = 'story'))))`

/** As SQL over a turn under this name, and `thread`. */
const isTakenOut = (turn: string) => `exists (
  select 1 from taken_out join safety_check story_check on story_check.id = taken_out.check_id
   where story_check.turn_id = ${turn}.id and taken_out.circle_id = thread.circle_id)`

/** Whether the whole circle can hear a story, as SQL over a turn under this name, and `thread`. */
const isOpenStory = (turn: string) => `(${turn}.speaker_confirmed_by is not null and not ${isTakenOut(turn)}
  and ${isFine({ kind: 'turn', id: `${turn}.id` })})`

/**
 * Whether the whole circle can hear a story in a thread, or anything that was told under it, as SQL over `thread`. Then
 * it may hear the question too, which stays when its story is deleted, and anybody may add a side. A side counts as well
 * when the one between was closed, or once it became a story of its own.
 */
export const hasOpenStory = `exists (
  select 1 from turn story where ${isOpenStory('story')} and story.thread_id in (
    select thread.id union all select side.id from thread side where side.told_under = thread.id))`

/**
 * Who may hear a turn, as SQL over `turn` and `thread`. The one definition: can() and every list use it.
 * The two people talking hear everything. The rest of the circle hears a story once its speaker is confirmed, unless a
 * core member took it out, and then the question it answers. Nobody hears anything after leaving the circle, or before
 * it was looked at, or while it waits, but for whoever said it. The same goes for a question for a child who may be there
 * no more, and for what its asker added to it.
 */
export function mayHear(viewer: Viewer, by?: Clock): string {
  return `(
    exists (select 1 from circle_member viewer
             where viewer.circle_id = thread.circle_id and viewer.person_id = ${viewer} and viewer.removed_at is null)
    and (
      ${isTheirOwn(viewer)}
      or ${isTalking(viewer)}
      or (turn.speaker_confirmed_by is not null and not ${isTakenOut('turn')})
      or (turn.kind = 'question' and ${hasOpenStory})
    )
    and (${isTheirOwn(viewer)} or not (turn.is_kept_back or ${isWaiting('turn', by)}
      or ${isUnanswered('turn.child_id', 'thread.circle_id')}))
    and (turn.author_id = ${viewer} or not ${isKeptFrom(viewer, by)})
    and ${isSafeFor({ kind: 'turn', id: 'turn.id', author: 'turn.author_id' }, viewer)}
  )`
}

/**
 * Whether someone may hear anything in another thread, as SQL. `id` says which, and may name neither `turn` nor
 * `thread`: inside, those are its own.
 */
export const mayHearIn = (id: string, viewer: Viewer) => `exists (
  select 1 from turn join thread on thread.id = turn.thread_id where thread.id = ${id} and ${mayHear(viewer)})`

/**
 * Which thread this is a side of, as SQL over `thread`. Null as well when they may hear nothing there, so nobody learns
 * from it that there is more.
 */
export const sideOf = (viewer: Viewer) =>
  `(select near.id from (select thread.side_of as id) near where ${mayHearIn('near.id', viewer)})`

/** When the circle first heard a story. A side is confirmed from the start, and only comes once it was found fine. */
const cameAt = (turn: string) => `case when ${turn}.speaker_confirmed_at is not null
  then greatest(${turn}.speaker_confirmed_at, ${turn}.created_at) end`

/**
 * Since when a turn has been there for someone who may hear it, as SQL over `turn` and `thread`. The two people talking
 * heard it when it was said. For the rest of the circle a story arrives once its speaker is confirmed, and the
 * question it answers comes just before it. One whose story was deleted came long ago, so it is never new again.
 */
export function heardSince(viewer: Viewer): string {
  return `case
    when ${isTheirOwn(viewer)} or ${isTalking(viewer)} then greatest(turn.created_at, turn.opens_at)
    else coalesce(${cameAt('turn')}, (
      select min(${cameAt('story')}) from turn story where story.thread_id = thread.id
    ) - interval '1 microsecond', turn.created_at)
  end`
}
