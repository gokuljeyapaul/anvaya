import type { Thread } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NOTHING, watches } from '../support/calm'
import { createChild, removeChild, updateChild } from '../support/children'
import { relativeIn, setRole } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks, renames, tells, titleFor } from '../support/conversations'
import { must } from '../support/people'
import { BAD, report, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: SafeFamily
let kavya: Someone
let thread: Thread
let childId: string

/** Meera asks Appa for her child, and the circle hears what he tells. */
beforeEach(async () => {
  family = await safeFamily()
  const { world, arjun, meera, appa, circle } = family
  kavya = await relativeIn(world, circle, 'Kavya')
  must(await setRole(arjun.call, circle, meera.id, 'core'))
  childId = must(await createChild(meera.call, circle)).id
  thread = await asks(meera, circle, appa, 'Why is the sea salty?', childId)
  await tells(appa, meera, thread)
  await world.settle()
})

describe('the title of a conversation', () => {
  beforeEach(async () => {
    must(await renames(family.meera.call, thread, 'By the sea'))
    await family.world.settle()
  })

  it('goes from open screens when it is taken away', async () => {
    const hears = await watches(kavya.call)
    must(await renames(family.appa.call, thread, null))
    expect(await titleFor(kavya.call, thread)).toBeUndefined()
    expect((await hears()).startAnew).toBe(true)
  })

  it('that is new is heard of once it was looked at, and one that is held by nobody', async () => {
    const hears = await watches(kavya.call)
    must(await renames(family.appa.call, thread, `By the ${BAD}`))
    await family.world.settle()
    expect(await hears()).toMatchObject(NOTHING)
    must(await renames(family.appa.call, thread, 'The storm'))
    await family.world.settle()
    expect(await titleFor(kavya.call, thread)).toBe('The storm')
    expect(await hears()).toMatchObject({ startAnew: false, hasNew: true })
  })

  it('goes from the screen of whoever reported it, and from everybody’s when two did', async () => {
    const { arjun, appa, world } = family
    const [reporter, other] = [await watches(arjun.call), await watches(appa.call)]
    must(await report(arjun.call, { kind: 'thread', id: thread.id }))
    await world.settle()
    expect((await reporter()).startAnew).toBe(true)
    expect(await other()).toMatchObject(NOTHING)
    must(await report(kavya.call, { kind: 'thread', id: thread.id }))
    await world.settle()
    expect((await other()).startAnew).toBe(true)
  })
})

describe('the nickname on a question', () => {
  it('that is corrected is asked for again', async () => {
    const hears = await watches(kavya.call)
    must(await updateChild(family.meera.call, childId, { name: 'Ammu', ageBand: '4-6' }))
    expect((await hears()).hasNew).toBe(true)
  })

  it('goes from open screens with the profile', async () => {
    const hears = await watches(kavya.call)
    must(await removeChild(family.meera.call, childId))
    expect((await hears()).startAnew).toBe(true)
  })
})
