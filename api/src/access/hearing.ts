/**
 * Who may hear a turn, as SQL over `turn` and `thread`. The one definition: can() and every list use it.
 * The two people talking hear everything. The rest of the circle hears a story once its speaker is confirmed,
 * and then the question it answers. Nobody hears anything after leaving the circle.
 */
export function mayHear(viewerParam: `$${number}`): string {
  return `(
    exists (select 1 from circle_member viewer
             where viewer.circle_id = thread.circle_id and viewer.person_id = ${viewerParam} and viewer.removed_at is null)
    and (
      thread.asked_by = ${viewerParam}
      or thread.teller_id = ${viewerParam}
      or turn.speaker_confirmed_by is not null
      or (turn.kind = 'question' and exists (
           select 1 from turn story where story.thread_id = thread.id and story.speaker_confirmed_by is not null))
    )
  )`
}
