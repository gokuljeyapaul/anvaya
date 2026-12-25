import { z } from 'zod'
import { endpoints } from '../endpoint'
import { CircleId, MediaId, PersonId, ReadingId } from '../ids'
import { Language, Name } from '../models'
import { LentVoice, Reading, Tale, ToRead, VOICE_PROMISES } from '../voice'
import { Done, member, MOST_CIRCLES, none, Paging, signedIn } from './parts'

const One = z.object({ readingId: ReadingId })
const InCircle = z.object({ circleId: CircleId })

/** Lending a voice, and stories read aloud in it. */
export const voices = endpoints({
  /** Null when they haven't lent it. */
  seeVoice: {
    method: 'GET',
    path: '/me/voice',
    access: signedIn,
    input: none,
    output: z.object({ voice: LentVoice.nullable() }),
  },
  /** The only way to say yes. Also changes the circles, or replaces the sample. */
  lendVoice: {
    method: 'PUT',
    path: '/me/voice',
    access: signedIn,
    input: z.object({
      /** Their own `voice_sample`, once it is `ready`. */
      mediaId: MediaId,
      circleIds: z.array(CircleId).min(1).max(MOST_CIRCLES),
      /** All of `VOICE_PROMISES`, in the same order. */
      understood: z.array(z.enum(VOICE_PROMISES)).refine((said) => said.join() === VOICE_PROMISES.join()),
    }),
    output: z.object({ voice: LentVoice }),
  },
  /** Deletes the sample and everything read in their voice. */
  takeVoiceBack: { method: 'DELETE', path: '/me/voice', access: signedIn, input: none, output: Done },
  /** Whose voice may be asked for in this circle. */
  seeVoices: {
    method: 'GET',
    path: '/circles/:circleId/voices',
    access: member('see_circle', 'circle'),
    input: InCircle,
    output: z.object({ people: z.array(z.object({ personId: PersonId, name: Name })) }),
  },

  /** What stands on our shelf. */
  seeTales: {
    method: 'GET',
    path: '/tales',
    access: signedIn,
    input: none,
    output: z.object({ tales: z.array(Tale) }),
  },
  /**
   * Gives back the one there is already, if anybody asked for the same. In the standard voice when `voiceOf` has not
   * lent theirs here. A story can only be read in the standard voice, or in its teller's own when they ask themselves.
   */
  askForReading: {
    method: 'POST',
    path: '/circles/:circleId/readings',
    access: member('ask_for_reading', 'circle'),
    input: InCircle.extend({ what: ToRead, language: Language, voiceOf: PersonId.nullable() }),
    output: Reading,
  },
  /** The last one asked for first. */
  seeReadings: {
    method: 'GET',
    path: '/circles/:circleId/readings',
    access: member('see_circle', 'circle'),
    input: Paging.extend({ circleId: CircleId }),
    output: z.object({ items: z.array(Reading), next: z.string().nullable() }),
  },
  seeReading: {
    method: 'GET',
    path: '/readings/:readingId',
    access: member('see_reading', 'reading'),
    input: One,
    output: Reading,
  },
  /** For whoever asked for it, and whoever's voice it is in. */
  deleteReading: {
    method: 'DELETE',
    path: '/readings/:readingId',
    access: member('delete_reading', 'reading'),
    input: One,
    output: Done,
  },
})
