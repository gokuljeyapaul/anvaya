import { z } from 'zod'
import { ChildId, CircleId, TurnId } from './ids'
import { Name, Named, Timestamp } from './models'
import { Scene } from './story'

export const AgeBand = z.enum(['0-3', '4-6', '7-9', '10-12'])
export type AgeBand = z.infer<typeof AgeBand>

/** An id that nothing has, so asking for it finds nothing, as with a circle that has just closed. */
export const NOWHERE = CircleId.parse('00000000-0000-0000-0000-000000000000')

/**
 * A nickname and an age group, and nothing else about them. Only their parents ever see this. `circleId` is where the
 * profile was made, and doesn't say that they are allowed there: `seeChildCircles` does. A second parent may not be in that
 * one. For them it is another where both they and the child are, or else `NOWHERE`.
 */
export const Child = z.object({ id: ChildId, circleId: CircleId, name: Name, ageBand: AgeBand })
export type Child = z.infer<typeof Child>

/** As everybody in a circle sees a child who is allowed there. A parent who isn't in it themselves isn't named. */
export const ChildHere = z.object({ id: ChildId, name: Name, parents: z.array(Named) })
export type ChildHere = z.infer<typeof ChildHere>

/** One circle, as the parents of a child see it. Both see every circle that either has said yes to, by its name. */
export const ChildCircle = z.object({
  circleId: CircleId,
  name: Name,
  /** Every parent has said yes. */
  isAllowed: z.boolean(),
  /** The one who asks has said yes. */
  saidYes: z.boolean(),
  /** Whose yes is missing. Never whether they have seen it, or said no. */
  waitsFor: z.array(Named),
})
export type ChildCircle = z.infer<typeof ChildCircle>

export const Parent = Named.extend({
  /** False for somebody who was asked and hasn't answered. */
  hasAgreed: z.boolean(),
})
export type Parent = z.infer<typeof Parent>

/** Somebody asks to look after a child together. Until the yes, it is all that the one who was asked can see. */
export const ParentRequest = z.object({
  childId: ChildId,
  name: Name,
  askedBy: Named,
  /**
   * Where the child is allowed now. Without a yes to one of them, the child goes from there. But one that an admin has
   * closed for now waits for their answer, and nothing ends in it. Its name is null for whoever isn't in it: say "a circle
   * that is closed for now".
   */
  circles: z.array(z.object({ circleId: CircleId, name: Name.nullable(), isClosed: z.boolean() })),
})
export type ParentRequest = z.infer<typeof ParentRequest>

/** For how long a phone is handed to a child. */
export const TimeLimit = z.enum(['10_minutes', '20_minutes', '30_minutes', 'no_limit'])
export type TimeLimit = z.infer<typeof TimeLimit>

/** What a phone in a child's hand hears about itself. */
export const ChildView = z.object({
  name: Name,
  /**
   * Until its time is over, and 0 from then on. Left out when there is no end. Never a time of day, because the clock of
   * a phone can be wrong. A screen never shows it to the child.
   */
  secondsLeft: z.int().min(0).optional(),
  /** A parent ended it from another phone. Then what plays stops too. */
  endedByParent: z.literal(true).optional(),
})
export type ChildView = z.infer<typeof ChildView>

/** For a parent, only about their own phones. The other parent has their own. */
export const ChildPhones = z.object({
  /** Each phone that is in this child's view now, and until when. Null without a time limit. */
  openOn: z.array(z.object({ until: Timestamp.nullable() })),
  /** What they chose the last time. Null before the first. */
  lastTimeLimit: TimeLimit.nullable(),
})
export type ChildPhones = z.infer<typeof ChildPhones>

/** Chosen by the adult, because the question that the story answered was never judged. */
export const StoryTitle = Name

/** `from` is what the teller is called. */
export const ChildStoryCard = z.object({ turnId: TurnId, title: StoryTitle, from: z.string() })
export type ChildStoryCard = z.infer<typeof ChildStoryCard>

/** `startMs` is when its first word is said in the recording. Left out where no time is known. */
export const ChildScene = Scene.extend({ startMs: z.int().min(0).optional() })
export type ChildScene = z.infer<typeof ChildScene>

/** All that a child ever gets of a story. The puppet show is an alpha feature, and `scenes` is empty without one. */
export const ChildStory = ChildStoryCard.extend({ url: z.url(), expiresAt: Timestamp, scenes: z.array(ChildScene) })
export type ChildStory = z.infer<typeof ChildStory>

/** As their adult sees it. One that isn't open has changed, and stays closed until the adult has looked again. */
export const OnShelf = z.object({ turnId: TurnId, title: StoryTitle, isOpen: z.boolean() })
export type OnShelf = z.infer<typeof OnShelf>
