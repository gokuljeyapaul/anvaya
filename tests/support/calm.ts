import type { Call } from '../../web/src/api/client'
import { createChild, removeChild } from './children'
import { send, setRole } from './circles'
import { minutesPass } from './letter-drafts'
import { must } from './people'
import { safeFamily } from './safety'
import type { SafeFamily } from './safety'
import type { World } from './world'

/** How many minutes something waits, unless a setting says otherwise. */
export const WAIT = 10

export interface CalmFamily extends SafeFamily {
  /** Meera's own. She runs the circle too. */
  childId: string
}

/** Arjun, Meera and Raman in one circle, where what was private waits as long as in the live app. */
export async function calmFamily(): Promise<CalmFamily> {
  const family = await safeFamily()
  const { world, arjun, meera, circle } = family
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  const { id: childId } = must(await createChild(meera.call, circle))
  world.change({ shareWaitMinutes: WAIT })
  return { ...family, childId }
}

/** Whatever waits is over, and the minute's own work has been done since. */
export async function waitIsOver(world: World): Promise<void> {
  await minutesPass(world, WAIT + 1)
  await world.tick()
}

export interface Changes {
  startAnew: boolean
  gone: { kind: string; id: string }[]
  hasNew: boolean
  live: boolean
  next: string
  askAgainInSeconds: number
}
export const seeChanges = (call: Call, since?: string) =>
  send<Changes>(call, 'seeChanges', { ...(since !== undefined && { since }) })

/** An open screen. Each time, it asks what has changed since the last time. */
export async function watches(call: Call): Promise<() => Promise<Changes>> {
  let { next } = must(await seeChanges(call))
  return async () => {
    const changes = must(await seeChanges(call, next))
    next = changes.next
    return changes
  }
}
export const NOTHING = { startAnew: false, gone: [], hasNew: false }
/** Whether a screen that was told this shows this thing no longer. */
export const drops = ({ startAnew, gone }: Changes, id: string) => startAnew || gone.some((one) => one.id === id)

/** How far away a time is, in minutes. */
export const minutesUntil = (time = '') => (Date.parse(time) - Date.now()) / 60_000

/**
 * What everybody in the circle hears when a child for whom nothing was ever made goes. They read who the children are
 * there, so they hear that much, and what was made for one, but can't be seen, must add nothing to it.
 */
export async function hearsWhenAnyChildGoes(
  { meera, circle }: CalmFamily,
  hears: () => Promise<Changes>,
): Promise<Partial<Changes>> {
  const { id } = must(await createChild(meera.call, circle))
  await hears()
  must(await removeChild(meera.call, id))
  const { startAnew, gone, hasNew } = await hears()
  return { startAnew, gone, hasNew }
}
