import { z } from 'zod'
import { ChildId, CircleId, TurnId } from './ids'
import { Name, Timestamp } from './models'
import { Scene } from './story'

export const AgeBand = z.enum(['0-3', '4-6', '7-9', '10-12'])
export type AgeBand = z.infer<typeof AgeBand>

/** A nickname and an age group, and nothing else about them. Only their own adult ever sees this. */
export const Child = z.object({ id: ChildId, circleId: CircleId, name: Name, ageBand: AgeBand })
export type Child = z.infer<typeof Child>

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
