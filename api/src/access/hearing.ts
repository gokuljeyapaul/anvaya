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

/** As SQL over a turn under this name, and `thread`. */
const isTakenOut = (turn: string) => `exists (
  select 1 from taken_out join safety_check story_check on story_check.id = taken_out.check_id
   where story_check.turn_id = ${turn}.id and taken_out.circle_id = thread.circle_id)`

/**
 * Who may hear a turn, as SQL over `turn` and `thread`. The one definition: can() and every list use it.
 * The two people talking hear everything. The rest of the circle hears a story once its speaker is confirmed,
 * and then the question it answers, unless a core member took it out. Nobody hears anything after leaving the circle, or
 * before it was looked at or while it waits, but for whoever said it. The same goes for a question for a child who may
 * be there no more.
 */
export function mayHear(viewer: Viewer, by?: Clock): string {
  return `(
    exists (select 1 from circle_member viewer
             where viewer.circle_id = thread.circle_id and viewer.person_id = ${viewer} and viewer.removed_at is null)
    and (
      ${isTheirOwn(viewer)}
      or ${isTalking(viewer)}
      or (turn.speaker_confirmed_by is not null and not ${isTakenOut('turn')})
      or (turn.kind = 'question' and exists (
           select 1 from turn story
            where story.thread_id = thread.id and story.speaker_confirmed_by is not null
              and not ${isTakenOut('story')} and ${isFine({ kind: 'turn', id: 'story.id' })}))
    )
    and (${isTheirOwn(viewer)} or not (turn.is_kept_back or ${isWaiting('turn', by)}))
    and ${isSafeFor({ kind: 'turn', id: 'turn.id', author: 'turn.author_id' }, viewer)}
  )`
}

/**
 * Since when a turn has been there for someone who may hear it, as SQL over `turn` and `thread`. The two people talking
 * heard it when it was said. For the rest of the circle a story arrives once its speaker is confirmed, and the
 * question it answers comes just before it.
 */
export function heardSince(viewer: Viewer): string {
  return `case
    when ${isTheirOwn(viewer)} or ${isTalking(viewer)} then greatest(turn.created_at, turn.opens_at)
    else coalesce(turn.speaker_confirmed_at, (
      select min(story.speaker_confirmed_at) from turn story where story.thread_id = thread.id
    ) - interval '1 microsecond')
  end`
}
