import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { calmFamily, waitIsOver } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { asks } from '../support/gatherings'
import { relativeIn } from '../support/circles'
import { createMemory, shareMemory } from '../support/memories'
import { must } from '../support/people'
import { hasNew, isNew, markSeen } from '../support/seen'
import { sharePost, unsharePost, writes } from '../support/timelines'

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

it('what waits lights up nobody’s circle, and it does once it opens, until they have seen it', async () => {
  const { world, arjun, meera, circle } = family
  const ids = {
    post: await writes(arjun.call, 'Our news'),
    memory: must(await createMemory(arjun.call, { title: 'Summer' })).id,
  }
  must(await sharePost(arjun.call, ids.post, circle))
  must(await shareMemory(arjun.call, ids.memory, circle))
  await world.settle()
  for (const [kind, id] of Object.entries(ids)) {
    expect([await hasNew(meera.call, circle), await isNew(meera.call, id)], kind).toEqual([false, undefined])
    expect(await markSeen(meera.call, kind, id), kind).toEqual({ ok: false, error: 'not_found' })
  }
  await waitIsOver(world)
  for (const [kind, id] of Object.entries(ids)) {
    expect([await hasNew(meera.call, circle), await isNew(meera.call, id)], kind).toEqual([true, true])
    must(await markSeen(meera.call, kind, id))
  }
  expect([await hasNew(meera.call, circle), await hasNew(arjun.call, circle)]).toEqual([false, false])
})

it('what is taken back goes out, while it waits and after it has opened', async () => {
  const { world, arjun, meera, circle } = family
  const [first, second] = [await writes(arjun.call, 'First'), await writes(arjun.call, 'Second')]
  for (const id of [first, second]) must(await sharePost(arjun.call, id, circle))
  must(await unsharePost(arjun.call, first, circle))
  await waitIsOver(world)
  expect([await isNew(meera.call, first), await isNew(meera.call, second)]).toEqual([undefined, true])
  must(await unsharePost(arjun.call, second, circle))
  expect([await hasNew(meera.call, circle), await isNew(meera.call, second)]).toEqual([false, undefined])
})

it('what began to wait before somebody came is new to them when it opens', async () => {
  const { world, arjun, circle } = family
  const id = await writes(arjun.call, 'Our news')
  must(await sharePost(arjun.call, id, circle))
  const kamala = await relativeIn(world, circle, 'Kamala')
  expect(await hasNew(kamala.call, circle)).toBe(false)
  await waitIsOver(world)
  expect([await hasNew(kamala.call, circle), await isNew(kamala.call, id)]).toEqual([true, true])
})
