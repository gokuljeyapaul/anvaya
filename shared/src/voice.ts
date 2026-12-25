import { z } from 'zod'
import { CircleId, MediaId, PersonId, ReadingId, TurnId } from './ids'
import { Language, Name, Timestamp } from './models'

/** What somebody is told before they lend their voice, in this order. A yes repeats every one of them. */
export const VOICE_PROMISES = [
  'this_is_my_own_voice',
  'i_am_an_adult',
  'reads_our_tales_and_my_stories',
  'only_in_the_circles_i_chose',
  'sample_goes_to_sarvam_each_time',
  'always_labelled_as_a_copy',
  'a_no_deletes_everything',
] as const
export type VoicePromise = (typeof VOICE_PROMISES)[number]

export const LentVoice = z.object({
  mediaId: MediaId,
  circles: z.array(z.object({ id: CircleId, name: Name })),
  agreedAt: Timestamp,
})
export type LentVoice = z.infer<typeof LentVoice>

/** Somebody who is still here, so there is always a name to show. */
const StillHere = z.object({ personId: PersonId, name: Name })

/** What to read. Never words: whoever asks can only point to something. */
export const ToRead = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('tale'), taleId: z.string().min(1).max(100) }),
  z.object({ kind: z.literal('story'), turnId: TurnId }),
])
export type ToRead = z.infer<typeof ToRead>

export const Reading = z.object({
  id: ReadingId,
  circleId: CircleId,
  what: z.discriminatedUnion('kind', [
    // Without a title once it has left our shelf.
    z.object({ kind: z.literal('tale'), taleId: z.string(), title: z.string().optional() }),
    z.object({ kind: z.literal('story'), turnId: TurnId }),
  ]),
  language: Language,
  voice: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('standard') }),
    z.object({ kind: z.literal('copied'), person: StillHere }),
  ]),
  /** Never anything else, so no screen can forget to say it. */
  madeByAi: z.literal(true),
  /** Null once they have closed their account. */
  askedBy: StillHere.nullable(),
  status: z.enum(['waiting', 'ready', 'failed', 'daily_limit']),
  url: z.url().nullable(),
  expiresAt: Timestamp.nullable(),
})
export type Reading = z.infer<typeof Reading>

export const Tale = z.object({
  id: z.string(),
  languages: z.array(z.object({ language: Language, title: z.string() })),
})
export type Tale = z.infer<typeof Tale>
