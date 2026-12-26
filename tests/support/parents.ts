import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { AGE_BANDS } from './children'
import type { Child } from './children'
import { joins } from './timelines'
import { relativeIn, send, setRole, startAlone } from './circles'
import type { Someone } from './circles'
import type { List } from './home'
import { must } from './people'
import { safeFamily } from './safety'
import type { SafeFamily } from './safety'
import type { World } from './world'

type Home = Pick<Circle, 'id'>
interface Named {
  personId: string
  name: string | null
}
export interface ChildCircle {
  circleId: string
  name: string
  isAllowed: boolean
  saidYes: boolean
  waitsFor: Named[]
}

export const childrenIn = (call: Call, { id }: Home) =>
  send<List<{ id: string; name: string; parents: Named[] }>>(call, 'seeCircleChildren', { circleId: id })
export const circlesOf = (call: Call, childId: string) => send<List<ChildCircle>>(call, 'seeChildCircles', { childId })
export const allowChild = (call: Call, childId: string, { id }: Home) =>
  send<object>(call, 'allowChild', { childId, circleId: id })
export const keepChildOut = (call: Call, childId: string, { id }: Home) =>
  send<object>(call, 'keepChildOut', { childId, circleId: id })
export const seeParents = (call: Call, childId: string) =>
  send<List<Named & { hasAgreed: boolean }>>(call, 'seeParents', { childId })
export const askParent = (call: Call, childId: string, { id }: Pick<Someone, 'id'>) =>
  send<object>(call, 'askParent', { childId, personId: id })
export const takeBackAsking = (call: Call, childId: string, { id }: Pick<Someone, 'id'>) =>
  send<object>(call, 'takeBackAsking', { childId, personId: id })
export const parentRequests = (call: Call) =>
  send<List<{ childId: string; name: string; askedBy: Named; circles: { circleId: string; name: string }[] }>>(
    call,
    'seeParentRequests',
    {},
  )
export const becomeParent = (call: Call, childId: string, circles: Home[] = []) =>
  send<object>(call, 'becomeParent', { childId, iAmTheirGuardian: true, circleIds: circles.map(({ id }) => id) })
export const stepBack = (call: Call, childId: string) => send<object>(call, 'stepBack', { childId })
export const keepOutChildren = (call: Call, { id }: Home, withoutChildren = true) =>
  send<Circle>(call, 'changeCircle', { circleId: id, withoutChildren })

export const BUJJI = { name: 'Bujji', ageBand: AGE_BANDS[1], iAmTheirGuardian: true }

export interface TwoCircles extends SafeFamily {
  /** Meera's child, allowed nowhere yet. Meera and Arjun both run the family's circle. */
  child: Child
  /** Meera runs it, and Arjun and Suresh are in it. */
  cousins: Circle
  suresh: Someone
}

export async function twoCircles(): Promise<TwoCircles> {
  const family = await safeFamily()
  const { world, arjun, meera, circle } = family
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const cousins = must(await startAlone(meera.call, 'Cousins'))
  const suresh = await relativeIn(world, cousins, 'Suresh')
  await joins(world, cousins, arjun)
  const child = must(await send<Child>(meera.call, 'createChild', { circleId: circle.id, ...BUJJI }))
  return { ...family, child, cousins, suresh }
}

/** Arjun has said yes to being the other parent, and to these circles. */
export async function bothParents({ arjun, meera, child }: TwoCircles, circles: Home[] = []): Promise<void> {
  for (const one of circles) must(await allowChild(meera.call, child.id, one))
  must(await askParent(meera.call, child.id, arjun))
  must(await becomeParent(arjun.call, child.id, circles))
}
export type { World }
