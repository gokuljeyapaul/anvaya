import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { startAlone } from '../support/circles'
import { aFamily } from '../support/family'
import type { Family } from '../support/family'
import { countOf, daysPass, everything, SHOW } from '../support/housekeeping'
import { must } from '../support/people'
import { seeCircleTimeline, sees } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }

describe('circles nobody opens', () => {
  let world: World
  let family: Family

  const begin = async (quietCircles: number | 'never') => {
    world = await createWorld({ keep: { quietCircles } })
    family = await aFamily(world)
  }
  beforeEach(() => begin(30))
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const opens = (call: Call, circle = family.circle) => call('seeCircle', { circleId: circle.id })

  it('are closed after their time, with everything in them, and nothing else', async () => {
    await daysPass(world, 29)
    expect(countOf(await world.cleanUp(), 'quietCircles')).toBe(0)
    must(await opens(family.arjun, family.cousins))
    await daysPass(world, 2)
    expect(countOf(await world.cleanUp(SHOW), 'quietCircles')).toBe(1)
    must(await family.arjun('seeThread', { threadId: family.threadId }))
    await daysPass(world, 31)

    expect(countOf(await world.cleanUp(), 'quietCircles')).toBeGreaterThan(0)
    expect(await opens(family.arjun)).toEqual(HIDDEN)
    expect(JSON.stringify(await everything(world))).not.toContain(family.circle.id)
    expect(await sees(family.meera.call)).toEqual(['Only for me', 'The beach at last'])
    // Meera's two pictures. Appa's story and the sound of his reply are gone.
    expect(world.files.stored.size).toBe(2)
  })

  it.each([
    ['looking at the circle', (call: Call) => opens(call)],
    ['reading its timeline', (call: Call) => seeCircleTimeline(call, family.circle)],
    ['listening to a story in it', (call: Call) => call('seeThread', { threadId: family.threadId })],
  ])('stay when anybody in them opens it: %s', async (_how, open) => {
    await daysPass(world, 20)
    must<unknown>(await open(family.meera.call))
    await daysPass(world, 20)
    await world.cleanUp()
    must(await opens(family.arjun))
    expect(await opens(family.arjun, family.cousins)).toEqual(HIDDEN)
  })

  it('stay when somebody outside tries to open them, but only as long as before', async () => {
    const outside = world.browser()
    const suresh = {
      name: 'Suresh',
      email: 'suresh@example.com',
      password: 'coffee-at-dawn',
      language: 'en-IN',
    } as const
    must(await outside('signUp', suresh))
    await daysPass(world, 20)
    expect(await opens(outside)).toEqual(HIDDEN)
    await daysPass(world, 11)
    await world.cleanUp()
    expect(await opens(family.arjun)).toEqual(HIDDEN)
  })

  it('begin their time when they are made', async () => {
    const fresh = must(await startAlone(family.arjun, 'Neighbours'))
    await daysPass(world, 29)
    await world.cleanUp()
    must(await opens(family.arjun, fresh))
  })

  it('note at most once a day that they were opened, and never by whom', async () => {
    await daysPass(world, 5)
    const before = await everything(world)
    const mentions = (all: Record<string, string[]>) => JSON.stringify(all).split(family.meera.id).length
    must(await opens(family.meera.call))
    await world.settle()
    const once = await everything(world)
    expect(mentions(once)).toBe(mentions(before))

    for (const call of [family.meera.call, family.arjun, family.appa]) must(await opens(call))
    await world.settle()
    expect(await everything(world)).toEqual(once)
  })

  it('stay for ever, unless somebody has turned this on', async () => {
    await begin('never')
    await daysPass(world, 4000)
    expect(countOf(await world.cleanUp(), 'quietCircles')).toBe(0)
    must(await opens(family.arjun))
  })
})
