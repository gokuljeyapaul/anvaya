import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newPerson, relativeIn, send, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { changeMemory, createMemory, put, putsIn, seeMemory, shareMemory, unshareMemory } from '../support/memories'
import type { Memory } from '../support/memories'
import { must } from '../support/people'
import { writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const BEHIND = { ok: false, error: 'look_again' }

let world: World
let arjun: Someone
let circle: Circle
let memory: Memory
beforeEach(async () => {
  world = await createWorld()
  arjun = await newPerson(world, 'Arjun')
  circle = must(await startAlone(arjun.call, 'Raman family'))
  const things = [put('post', await writes(arjun.call, 'The beach'))]
  memory = must(await createMemory(arjun.call, { title: 'Summer', things, circleIds: [circle.id] }))
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const change = (what: object) =>
  changeMemory(arjun.call, memory.id, { title: 'Summer', things: putsIn(memory), ...what })

it('says when it was last changed, a new time for each change', async () => {
  const times = [memory.changedAt]
  for (const title of ['One', 'Two']) {
    const changed = must(await change({ title }))
    expect(must(await seeMemory(arjun.call, memory.id))).toEqual(changed)
    times.push(changed.changedAt)
  }
  expect(times).not.toContain(null)
  expect(new Set(times).size).toBe(3)
  expect(times.toSorted()).toEqual(times)
})

it('tells nobody but its owner, who would learn that it was changed', async () => {
  must(await change({ title: 'Our summer' }))
  const meera = await relativeIn(world, circle, 'Meera')
  expect(must(await seeMemory(meera.call, memory.id))).toMatchObject({ title: 'Our summer', changedAt: null })
})

it('refuses any change from what they saw before the last one, and changes nothing', async () => {
  const newest = must(await change({ title: 'Our summer', text: 'We were small.' }))
  for (const what of [{ title: 'Mine' }, { things: [] }, { title: 'Our summer', text: 'We were small.' }]) {
    expect(await change({ ...what, changedAt: memory.changedAt })).toEqual(BEHIND)
  }
  expect(must(await seeMemory(arjun.call, memory.id))).toEqual(newest)
  // After looking again, it works.
  must(await change({ title: 'Mine', changedAt: newest.changedAt }))
})

it('has to be told what they saw', async () => {
  const without = { memoryId: memory.id, title: 'Mine', text: null, happened: null, things: [] }
  expect(await send(arjun.call, 'changeMemory', without)).toEqual({ ok: false, error: 'invalid_request' })
  expect(must(await seeMemory(arjun.call, memory.id))).toEqual(memory)
})

it('isn’t behind because it was shared or not in between, which loses nothing', async () => {
  const cousins = must(await startAlone(arjun.call, 'Cousins'))
  must(await shareMemory(arjun.call, memory.id, cousins))
  must(await unshareMemory(arjun.call, memory.id, circle))
  const changed = must(await change({ title: 'Our summer', changedAt: memory.changedAt }))
  expect(changed).toMatchObject({ title: 'Our summer', circles: [cousins.id] })
})
