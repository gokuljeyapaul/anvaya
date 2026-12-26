import { z } from 'zod'
import { Circle, Timestamp } from './models'

/** On top of somebody's own Home, and no more than fit there. */
export const MOST_PINNED = 3

/** One of their own circles, with what only they are told. */
export const CircleAtHome = Circle.extend({
  /** Its place among those they pinned, from 1. */
  pinned: z.int().min(1).max(MOST_PINNED).nullable(),
  /** The newest on its timeline that they can see. */
  lastArrivedAt: Timestamp.nullable(),
  /** Something on its timeline is new to them, or something said there is in their news. */
  hasNew: z.boolean(),
})
export type CircleAtHome = z.infer<typeof CircleAtHome>
