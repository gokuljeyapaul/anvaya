import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { send } from './circles'
import type { List } from './home'
import { must } from './people'

/** A circle as the ring at home has it. */
export interface CircleAtHome extends Circle {
  /** Its place among those they pinned, from 1. */
  pinned: number | null
  lastArrivedAt: string | null
  hasNew: boolean
}

export const circlesOf = async (call: Call) => must(await send<List<CircleAtHome>>(call, 'seeCircles', {})).items
/** All of them at once, in this order. */
export const pinCircles = (call: Call, circleIds: (string | undefined)[]) =>
  send<object>(call, 'pinCircles', { circleIds })
