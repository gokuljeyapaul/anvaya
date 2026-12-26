import { z } from 'zod'

import { CircleId, LetterDraftId, LetterId } from './ids'
import { ForChild, Language, Media, Named, Timestamp } from './models'
import { Check } from './safety'

const Day = z.iso.date()

/** All that somebody learns about a letter before it lands. Add nothing here that could give away more. */
export const Envelope = z.object({
  id: LetterId,
  from: Named,
  /** The child its writer made it for. Left out when there is none, or once the profile has gone. */
  forChild: ForChild.optional(),
  onItsWay: z.literal(true),
  /** The day it is then where they live. */
  landsOn: Day,
})
export type Envelope = z.infer<typeof Envelope>

/** How a letter is getting on, for one of the people it is for. */
export const Delivery = z.object({
  person: Named,
  /** `waits_for_you` until its sender has said that its reader is really them. The reader doesn't know of it. */
  status: z.enum(['on_its_way', 'waits_for_you', 'landed', 'not_delivered']),
  landsAt: Timestamp,
  /** The day it is then where that person lives. */
  landsOn: Day,
})
export type Delivery = z.infer<typeof Delivery>

/** Where AI got the words, before their writer corrected them. Left out when somebody typed them. */
export const TextFrom = z.enum(['speech', 'pages'])
export type TextFrom = z.infer<typeof TextFrom>

/** An open letter. */
export const Letter = z.object({
  id: LetterId,
  from: Named,
  /** The child its writer made it for. Left out when there is none, or once the profile has gone. */
  forChild: ForChild.optional(),
  /** Null when it is for everyone in the circle. */
  to: Named.nullable(),
  /** Where everybody has it, if the person looking is in there. Empty for one that is for one person only. */
  circles: z.array(CircleId),
  text: z.string().nullable(),
  textFrom: TextFrom.optional(),
  /** In the order they were chosen. */
  media: z.array(Media),
  sentAt: Timestamp,
  /** Null for everyone but its sender. */
  deliveries: z.array(Delivery).nullable(),
  /** Until then its reader doesn't even hear that it is on its way. Left out for everyone but its sender, and after it. */
  opensAt: Timestamp.optional(),
  check: Check.optional(),
})
export type Letter = z.infer<typeof Letter>

/** `daily_limit` waits until there is money again. `failed` means AI couldn't do it, and won't try again. */
const MadeStatus = z.enum(['waiting', 'ready', 'failed', 'daily_limit'])

/** What AI made of something spoken or handwritten. Only its writer ever sees this. */
export const LetterDraft = z.object({
  id: LetterDraftId,
  /**
   * With `too_long`, the recording is longer than half an hour, and with `unknown_length` we can't tell. It can be sent
   * as it is, with typed words or without.
   */
  status: z.enum([...MadeStatus.options, 'too_long', 'unknown_length']),
  /** Null until it is ready. Empty when every word is doubtful. */
  text: z.string().nullable(),
  /** Words that are not in the text, because the writer may have crossed them out. Ask them before it is sent. */
  doubtful: z.array(z.string()),
  /** In the order they were given. */
  media: z.array(Media),
})
export type LetterDraft = z.infer<typeof LetterDraft>

/** Made by AI, and never the writer's own words. Always show it as that, with the letter itself beside it. */
export const LetterTranslation = z.object({
  language: Language,
  status: MadeStatus,
  text: z.string().nullable(),
})
export type LetterTranslation = z.infer<typeof LetterTranslation>
