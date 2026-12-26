import { mayHear } from './hearing'
import { isVoiceOpenTo } from './knowing'
import type { Viewer } from './viewer'

/** Where a reading is kept, as SQL over `reading`. The same place every time it is tried. */
export const READING_PLACE = `'readings/' || reading.id`

/**
 * Who may hear something read aloud, as SQL over `reading`. The one definition: can() and every list use it.
 * Everyone in its circle may hear a tale. A story is only for those who may hear the story itself, and a copied voice
 * only for those it is open to.
 */
export function maySeeReading(viewer: Viewer): string {
  return `(
    exists (select 1 from circle_member member
             where member.circle_id = reading.circle_id and member.person_id = ${viewer} and member.removed_at is null)
    and (reading.turn_id is null or exists (
      select 1 from turn join thread on thread.id = turn.thread_id
       where turn.id = reading.turn_id and ${mayHear(viewer)}))
    and (reading.voice_of is null
      or ${isVoiceOpenTo({ circle: 'reading.circle_id', owner: 'reading.voice_of', listener: viewer })})
  )`
}
