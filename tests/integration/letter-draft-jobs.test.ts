import { inspect } from 'node:util'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  allowAi,
  catchUp,
  draftWorld,
  failure,
  lettersLeft,
  seeDraft,
  showsPage,
  speaks,
  spentIn,
  SPOKEN,
  startDraft,
  times,
  WRITTEN,
} from '../support/letter-drafts'
import type { DraftWorld, Helpers } from '../support/letter-drafts'
import { twoWriters } from '../support/letters'
import type { Writers } from '../support/letters'
import { must } from '../support/people'

/** Longer than a step may take before it counts as interrupted. */
const HALF_AN_HOUR = 31
/** What a recording of less than a minute costs. */
const A_MINUTE = 50
const SECONDS_USED = 7

let world: DraftWorld
let family: Writers
let helpers: Helpers

const start = async (dailyLimitPaise?: number) => {
  world = await draftWorld(dailyLimitPaise === undefined ? {} : { dailyLimitPaise })
  ;({ helpers } = world)
  family = await twoWriters(world)
  await allowAi(family.arjun.call)
}
beforeEach(() => start())

async function begin(kind: 'letter' | 'pages' = 'letter'): Promise<string> {
  const { call } = family.arjun
  const media = kind === 'letter' ? await speaks(world, call) : await showsPage(world, call)
  const { id } = must(await startDraft(call, [media]))
  await world.settle()
  return id
}
const see = async (id: string) => must(await seeDraft(family.arjun.call, id))
/** The database goes away for one query, just after this happened. */
function losesTheDatabaseAfter(step: 'start_pages' | 'look_letter'): void {
  let lost = false
  helpers.before[step] = (time) => {
    lost = time === 1
  }
  world.beforeQuery = () => {
    if (!lost) return
    lost = false
    throw new Error('The database is away')
  }
}

describe('working on a draft', () => {
  it('pays once however long it takes, and counts only the seconds used', async () => {
    helpers.working = true
    const id = await begin()
    expect(await spentIn(world)).toBe(A_MINUTE)
    await catchUp(world, 25)
    expect(await see(id)).toMatchObject({ status: 'waiting' })
    helpers.working = false
    await catchUp(world)
    expect(await see(id)).toMatchObject({ status: 'ready', text: SPOKEN })
    await catchUp(world)
    expect(times(helpers, 'start_letter')).toBe(1)
    expect(await spentIn(world)).toBe(SECONDS_USED)
    expect(world.problems).toEqual([])
  })

  it.each(['letter', 'pages'] as const)('picks up a paid %s after a new release', async (kind) => {
    helpers.working = true
    const id = await begin(kind)
    world.restart()
    helpers.working = false
    await catchUp(world, 3, HALF_AN_HOUR)
    expect(await see(id)).toMatchObject({ status: 'ready', text: kind === 'letter' ? SPOKEN : WRITTEN })
    expect(times(helpers, kind === 'letter' ? 'start_letter' : 'start_pages')).toBe(1)
  })

  it('keeps the words before it has them forgotten, so losing them once costs nothing', async () => {
    losesTheDatabaseAfter('look_letter')
    helpers.before.forget_letter = () => {
      expect(times(helpers, 'look_letter')).toBeGreaterThan(1)
    }
    const id = await begin()
    await catchUp(world, 4, HALF_AN_HOUR)
    expect(await see(id)).toMatchObject({ status: 'ready', text: SPOKEN })
    expect(times(helpers, 'start_letter')).toBe(1)
    expect(await spentIn(world)).toBe(SECONDS_USED)
    expect(lettersLeft(helpers)).toBe(0)
  })

  it('finds the same paid pages again when their id was lost', async () => {
    losesTheDatabaseAfter('start_pages')
    const id = await begin('pages')
    await catchUp(world, 4, HALF_AN_HOUR)
    expect(await see(id)).toMatchObject({ status: 'ready', text: WRITTEN })
    expect(helpers.jobs.size).toBe(1)
  })

  it('looks again when looking fails, without paying again', async () => {
    helpers.before.look_letter = (time) => {
      if (time <= 2) throw failure('Sarvam503', true, 'retry')
    }
    const id = await begin()
    await catchUp(world, 5)
    expect(await see(id)).toMatchObject({ status: 'ready' })
    expect(times(helpers, 'start_letter')).toBe(1)
  })

  it('starts over when Dictate failed for free, and gives up after three', async () => {
    helpers.before.look_letter = () => {
      throw failure('DictationFailed', false, 'retry')
    }
    const id = await begin()
    await catchUp(world, 12)
    expect(await see(id)).toMatchObject({ status: 'failed', text: null })
    expect(times(helpers, 'start_letter')).toBe(3)
    expect(await spentIn(world)).toBe(0)
    expect(lettersLeft(helpers)).toBe(0)
    expect(world.problems).not.toEqual([])
    expect(inspect(world.problems, { depth: 10 })).not.toContain(SPOKEN)
  })

  it('shows the words even while they cannot be forgotten yet, and forgets them later', async () => {
    helpers.tooEarlyToForget = true
    const id = await begin()
    await catchUp(world, 5)
    expect(await see(id)).toMatchObject({ status: 'ready', text: SPOKEN })
    expect(lettersLeft(helpers)).toBe(1)
    helpers.tooEarlyToForget = false
    await catchUp(world)
    expect(lettersLeft(helpers)).toBe(0)
    const asked = times(helpers, 'forget_letter')
    await catchUp(world)
    expect(times(helpers, 'forget_letter')).toBe(asked)
  })

  it('waits at the daily limit, says so, and goes on when there is money again', async () => {
    await start(A_MINUTE + 25)
    helpers.working = true
    const first = await begin()
    const second = await begin()
    await catchUp(world, 5)
    expect([(await see(first)).status, (await see(second)).status]).toEqual(['waiting', 'daily_limit'])
    expect(times(helpers, 'start_letter')).toBe(1)
    helpers.working = false
    await catchUp(world, 4)
    expect([(await see(first)).status, (await see(second)).status]).toEqual(['ready', 'ready'])
    expect(world.problems).toEqual([])
  })

  it('stops when its writer no longer allows AI, and has the recording forgotten', async () => {
    helpers.working = true
    const id = await begin()
    await allowAi(family.arjun.call, false)
    helpers.working = false
    await catchUp(world, 4)
    expect(await see(id)).toMatchObject({ status: 'failed', text: null })
    expect(lettersLeft(helpers)).toBe(0)
    expect(times(helpers, 'start_letter')).toBe(1)
  })
})
