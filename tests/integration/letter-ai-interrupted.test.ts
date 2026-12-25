import { inspect } from 'node:util'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  allowAi,
  catchUp,
  draftWorld,
  failure,
  lettersLeft,
  minutesPass,
  readLetterIn,
  seeDraft,
  speaks,
  spentIn,
  SPOKEN,
  startDraft,
  times,
} from '../support/letter-drafts'
import type { DraftWorld, Helpers, Step } from '../support/letter-drafts'
import { twoWriters, writeTo } from '../support/letters'
import type { Writers } from '../support/letters'
import { must } from '../support/people'

/** Longer than a step may take before it counts as interrupted. */
const HALF_AN_HOUR = 31
/** What a recording of less than a minute costs. */
const A_MINUTE = 50

let world: DraftWorld
let family: Writers
let helpers: Helpers
beforeEach(async () => {
  world = await draftWorld()
  ;({ helpers } = world)
  family = await twoWriters(world)
  await allowAi(family.arjun.call)
})

async function begin(): Promise<string> {
  const { call } = family.arjun
  return must(await startDraft(call, [await speaks(world, call)])).id
}
const see = async (id: string) => must(await seeDraft(family.arjun.call, id))

/** Another worker's catch-up. It can't wait for one that died, and may die as well. */
async function anotherWorker(minutes = HALF_AN_HOUR): Promise<void> {
  await minutesPass(world, minutes)
  world.restart()
  await Promise.race([world.tickAlone(), new Promise((resolve) => setTimeout(resolve, 300))])
}

/** Sarvam does the work, but whoever asked never hears back until `letGo`. */
function neverHearsBack(product: 'dictation' | 'translation'): { letGo: () => void } {
  const released: (() => void)[] = []
  const held =
    <Given, T>(work: (given: Given) => Promise<T>) =>
    async (given: Given): Promise<T> => {
      const answer = await work(given)
      await new Promise<void>((resolve) => released.push(resolve))
      return answer
    }
  const { dictation, translation } = helpers.ai
  if (product === 'dictation') dictation.startTidying = held(dictation.startTidying.bind(dictation))
  else translation.translate = held(translation.translate.bind(translation))
  return {
    letGo: () => {
      for (const release of released.splice(0)) release()
    },
  }
}
const hasDone = (step: Step, count = 1) =>
  vi.waitFor(() => {
    expect(times(helpers, step)).toBe(count)
  })

describe('a worker that dies after a dictation has started, before its id is saved', () => {
  it('is never followed by a second start, and the writer hears that it failed', async () => {
    const { letGo } = neverHearsBack('dictation')
    const id = await begin()
    await hasDone('start_letter')
    await anotherWorker(10)
    expect(await see(id)).toMatchObject({ status: 'working' })
    for (let time = 0; time < 5; time += 1) await anotherWorker()
    expect(await see(id)).toMatchObject({ status: 'failed', text: null })
    expect(times(helpers, 'start_letter')).toBe(1)

    // If it was only slow, nobody wants the recording there any more.
    letGo()
    await world.settle()
    await catchUp(world, 4)
    expect(await see(id)).toMatchObject({ status: 'failed', text: null })
    expect(times(helpers, 'start_letter')).toBe(1)
    expect(lettersLeft(helpers)).toBe(0)
  })

  it('is what a failed start that may have been paid for looks like too', async () => {
    helpers.before.start_letter = () => {
      throw failure('Sarvam504', true, 'retry')
    }
    const id = await begin()
    await world.settle()
    await catchUp(world, 6, HALF_AN_HOUR)
    expect(await see(id)).toMatchObject({ status: 'failed', text: null })
    expect(times(helpers, 'start_letter')).toBe(1)
    // It may have been charged, so the money doesn't come back.
    expect(await spentIn(world)).toBe(A_MINUTE)
    expect(world.problems).toHaveLength(1)
    expect(inspect(world.problems, { depth: 10 })).not.toContain(SPOKEN)
  })

  it('is not the end when the start surely cost nothing', async () => {
    helpers.before.start_letter = (time) => {
      if (time === 1) throw failure('Sarvam429', false, 'retry')
    }
    const id = await begin()
    await world.settle()
    await catchUp(world, 4)
    expect(await see(id)).toMatchObject({ status: 'ready', text: SPOKEN })
    expect(times(helpers, 'start_letter')).toBe(2)
  })
})

it('stops asking to forget a recording after 10 failures in a row, and the words stay', async () => {
  helpers.before.forget_letter = () => {
    throw failure('Sarvam500', false, 'retry')
  }
  const id = await begin()
  await world.settle()
  await catchUp(world, 9, 15)
  expect(times(helpers, 'forget_letter')).toBeGreaterThan(5)
  await catchUp(world, 15, 15)
  expect(times(helpers, 'forget_letter')).toBe(10)
  expect(await see(id)).toMatchObject({ status: 'ready', text: SPOKEN })
  expect(inspect(world.problems, { depth: 10 })).not.toContain(SPOKEN)
})

it('pays for a translation at most three times when its worker dies each time, and then says it failed', async () => {
  const { arjun, meera, circle } = family
  neverHearsBack('translation')
  const { id } = must(await writeTo(arjun.call, circle, meera, 'The mangoes came'))
  must(await readLetterIn(meera.call, id, 'ta-IN'))
  await hasDone('translate_letter')
  for (let time = 0; time < 7; time += 1) await anotherWorker()
  expect(times(helpers, 'translate_letter')).toBe(3)
  const failed = { language: 'ta-IN', status: 'failed', text: null }
  for (const { call } of [meera, arjun]) expect(must(await readLetterIn(call, id, 'ta-IN'))).toEqual(failed)
  await anotherWorker()
  expect(times(helpers, 'translate_letter')).toBe(3)
})
