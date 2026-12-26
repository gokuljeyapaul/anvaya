import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { calmFamily, waitIsOver } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { asks } from '../support/gatherings'
import { must } from '../support/people'
import { sharePost, writes } from '../support/timelines'

/** SPEC 27 where it meets 11.15: what a circle says of itself on Home. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const atHome = async (call: Call) => {
  const { items } = must(await call('seeCircles', {}))
  return items.map(({ lastArrivedAt, hasNew }) => ({ lastArrivedAt, hasNew }))
}

it('nobody can tell from Home that a post waits, and then it is there', async () => {
  const { world, arjun, meera, circle } = family
  const before = await atHome(meera.call)
  must(await sharePost(arjun.call, await writes(arjun.call, 'Our news'), circle))
  await world.settle()
  await world.tick()
  expect(await atHome(meera.call)).toEqual(before)
  await waitIsOver(world)
  expect(await atHome(meera.call)).not.toEqual(before)
})

it('nor that a question for a child does', async () => {
  const { world, arjun, meera, circle, childId } = family
  const before = await atHome(arjun.call)
  must(await asks(meera.call, circle, arjun, 'Why is the sea salty?', { forChildId: childId }))
  await world.settle()
  await world.tick()
  expect(await atHome(arjun.call)).toEqual(before)
  expect(before).toEqual([{ lastArrivedAt: null, hasNew: false }])
  await waitIsOver(world)
  expect(await atHome(arjun.call)).toMatchObject([{ hasNew: true }])
})
