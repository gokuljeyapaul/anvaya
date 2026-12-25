import type { Viewer } from './viewer'

/**
 * Who may hear a turn, as SQL over `turn` and `thread`. The one definition: can() and every list use it.
 * The two people talking hear everything. The rest of the circle hears a story once its speaker is confirmed,
 * and then the question it answers. Nobody hears anything after leaving the circle.
 */
export function mayHear(viewer: Viewer): string {
  return `(
    exists (select 1 from circle_member viewer
             where viewer.circle_id = thread.circle_id and viewer.person_id = ${viewer} and viewer.removed_at is null)
    and (
      thread.asked_by = ${viewer}
      or thread.teller_id = ${viewer}
      or turn.speaker_confirmed_by is not null
      or (turn.kind = 'question' and exists (
           select 1 from turn story where story.thread_id = thread.id and story.speaker_confirmed_by is not null))
    )
  )`
}

/**
 * Since when a turn has been there for someone who may hear it, as SQL over `turn` and `thread`. The two people talking
 * heard it when it was said. For the rest of the circle a story arrives once its speaker is confirmed, and the
 * question it answers comes just before it.
 */
export function heardSince(viewerParam: `$${number}`): string {
  return `case
    when ${viewerParam} in (thread.asked_by, thread.teller_id) then turn.created_at
    else coalesce(turn.speaker_confirmed_at, (
      select min(story.speaker_confirmed_at) from turn story where story.thread_id = thread.id
    ) - interval '1 microsecond')
  end`
}
