import { z } from 'zod'
import { ChildId, CircleId, TurnId } from './ids'
import { Name, Named, Timestamp } from './models'
import { Scene } from './story'

export const AgeBand = z.enum(['0-3', '4-6', '7-9', '10-12'])
export type AgeBand = z.infer<typeof AgeBand>

/**
 * A nickname and an age group, and nothing else about them. Only their parents ever see this. `circleId` is where the
 * profile was made, and doesn't say that they are allowed there. It is null for a parent who isn't in it.
 */
export const Child = z.object({ id: ChildId, circleId: CircleId.nullable(), name: Name, ageBand: AgeBand })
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
  /** Where the child is allowed now. Without a yes to one of them, the child goes from there. */
  circles: z.array(z.object({ circleId: CircleId, name: Name })),
})
export type ParentRequest = z.infer<typeof ParentRequest>

/** Whom an adult made something for. The id is only there for that adult. */
export const ForChild = z.object({ name: Name, childId: ChildId.optional() })
export type ForChild = z.infer<typeof ForChild>

/** Chosen by the adult, because the question that the story answered was never judged. */
export const StoryTitle = Name

/** `from` is what the teller is called. */
export const ChildStoryCard = z.object({ turnId: TurnId, title: StoryTitle, from: z.string() })
export type ChildStoryCard = z.infer<typeof ChildStoryCard>

/** All that a child ever gets of a story. The puppet show is an alpha feature, and `scenes` is empty without one. */
export const ChildStory = ChildStoryCard.extend({ url: z.url(), expiresAt: Timestamp, scenes: z.array(Scene) })
export type ChildStory = z.infer<typeof ChildStory>

/** As their adult sees it. One that isn't open has changed, and stays closed until the adult has looked again. */
export const OnShelf = z.object({ turnId: TurnId, title: StoryTitle, isOpen: z.boolean() })
export type OnShelf = z.infer<typeof OnShelf>
