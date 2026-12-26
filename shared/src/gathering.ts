import { z } from 'zod'
import { CircleId, GatheringId, ThreadId, TurnId } from './ids'
import { Named, Thread, ThreadCard } from './models'

/** Whoever was asked and hasn't told their story yet, as far as the person looking may know. */
export const WaitingFor = z.object({ threadId: ThreadId, teller: Named })
export type WaitingFor = z.infer<typeof WaitingFor>

/** A question with everything that belongs to it. Only what the person looking may hear, and no hint of anything else. */
export const Gathering = z.object({
  id: GatheringId,
  circleId: CircleId,
  /**
   * The question with its story, then the sides, and what whoever asked asked further, in the order they were begun.
   * So nothing changes its place when more is told.
   */
  threads: z.array(Thread),
  waitingFor: z.array(WaitingFor),
  /** Where this story came from. Null as well when they may hear nothing there. */
  startedFrom: ThreadCard.nullable(),
  /** New stories that began here, those that were a side here before among them. */
  ledTo: z.array(ThreadCard),
})
export type Gathering = z.infer<typeof Gathering>

/**
 * The same on a timeline, as short as possible. The question and the two people are of the first thread in which the
 * person looking may hear anything, so nothing says that there was one before it.
 */
export const GatheringCard = ThreadCard.omit({ id: true, readAloud: true, check: true }).extend({
  gatheringId: GatheringId,
  waitingFor: z.array(WaitingFor),
  /** How many sides this person may hear. */
  sides: z.int().min(0),
  /** What brought the entry to its place. */
  latest: z.object({
    threadId: ThreadId,
    turnId: TurnId,
    /** A side is a story too, because an app from before would leave out an entry with a kind it doesn't know. */
    kind: z.enum(['question', 'story', 'reply']),
    /** Only when it is one of the `sides`. */
    isSide: z.literal(true).optional(),
    from: Named,
  }),
})
export type GatheringCard = z.infer<typeof GatheringCard>
