import type { CircleId, Input, PersonId, Reading, ReadingId } from '@anvaya/shared'
import { isStillIn } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import { beginReading } from '../../jobs'
import type { PlayLink } from '../links'
import type { Shelf } from '../tales'
import type { Trash } from '../trash'
import { mayRead, voiceFor } from './asking'
import { forgetReading } from './forgetting'
import { pageOf, readReadings } from './reading'

export {
  forgetReadingsIn,
  forgetReadingsInVoice,
  forgetReadingsOfTurns,
  forgetWhatAiMadeOf,
  forgetWhoAsked,
} from './forgetting'

export interface ReadingsNeeds {
  db: DatabasePort
  playLink: PlayLink
  shelf: Shelf
  trash: Trash
  /** Starts work on what has just been asked for. Nobody waits for it. */
  wake: () => void
  background: (work: Promise<void>) => void
}

/** Tales and stories read aloud for a circle. Owns: reading. */
export function createReadings({ db, playLink, shelf, trash, wake, background }: ReadingsNeeds) {
  const readOne = async (tx: DatabasePort, viewer: PersonId, id: ReadingId): Promise<Reading | null> =>
    (await readReadings(tx, { playLink, shelf }, viewer, 'reading.id = $2', [id]))[0] ?? null

  return {
    tales: () => shelf.all(),

    /** Whoever asks for the same gets the same, and it is paid for once. One that had failed is tried again. */
    async ask(asker: PersonId, input: Input<'askForReading'>): Promise<Reading | 'not_found' | 'invalid_request'> {
      const { circleId, what, language } = input
      const reading = await db.transaction(async (tx) => {
        if (!(await isStillIn(tx, asker, [circleId]))) return 'not_found'
        if (!(await mayRead(tx, shelf, asker, input))) return 'invalid_request'
        const voice = await voiceFor(tx, asker, input)
        if (!voice) return 'invalid_request'

        const [saved] = await tx.query<{ id: ReadingId }>(
          `insert into reading (circle_id, tale_id, turn_id, language, voice_of, asked_by)
           values ($1, $2, $3, $4, $5, $6)
           on conflict (circle_id, tale_id, turn_id, language, voice_of)
           do update set asked_by = coalesce(reading.asked_by, excluded.asked_by)
           returning id`,
          [
            circleId,
            what.kind === 'tale' ? what.taleId : null,
            what.kind === 'story' ? what.turnId : null,
            language,
            voice.of,
            asker,
          ],
        )
        if (!saved) throw new Error('An insert returned no id')
        await beginReading(tx, saved.id)
        return (await readOne(tx, asker, saved.id)) ?? 'not_found'
      })
      wake()
      return reading
    },

    see: (viewer: PersonId, readingId: ReadingId) => readOne(db, viewer, readingId),
    /** Null when `before` is not one of ours. */
    inCircle: (viewer: PersonId, paging: { circleId: CircleId; before?: string | undefined; limit: number }) =>
      pageOf(db, { playLink, shelf }, viewer, paging),

    /** False when it was already gone. */
    async remove(readingId: ReadingId): Promise<boolean> {
      const removed = await db.transaction((tx) => forgetReading(tx, trash, readingId))
      background(trash.empty())
      return removed
    },
  }
}

export type Readings = ReturnType<typeof createReadings>
