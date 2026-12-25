import { z } from 'zod'
import { LetterId } from './ids'
import { Media, Named, Timestamp } from './models'

const Day = z.iso.date()

/** All that somebody learns about a letter before it lands. Add nothing here that could give away more. */
export const Envelope = z.object({
  id: LetterId,
  from: Named,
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

/** An open letter. */
export const Letter = z.object({
  id: LetterId,
  from: Named,
  /** Null when it is for everyone in the circle. */
  to: Named.nullable(),
  text: z.string().nullable(),
  /** In the order they were chosen. */
  media: z.array(Media),
  sentAt: Timestamp,
  /** Null for everyone but its sender. */
  deliveries: z.array(Delivery).nullable(),
})
export type Letter = z.infer<typeof Letter>
