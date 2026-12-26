import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { calmFamily, drops, minutesUntil, NOTHING, WAIT, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import { addSide, asks, cardsOf, handOver, says, seeGathering, waitedFor } from '../support/gatherings'
import { must } from '../support/people'
import { NOT_FOUND } from '../support/safety'

/** SPEC 27 for what belongs to a question: stage 26 and the wait know of each other. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

const SALT = 'Why is the sea salty?'
let family: CalmFamily
let paati: Someone
beforeEach(async () => {
  family = await calmFamily()
  paati = await relativeIn(family.world, family.circle, 'Kamala')
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const asksForHer = async (more: object = {}) => {
  const { world, meera, arjun, circle, childId } = family
  const { thread } = must(await asks(meera.call, circle, arjun, SALT, { forChildId: childId, ...more }))
  await world.settle()
  return thread.id
}

it('a question for a child says on its card until when it can be stopped, only to who asked it', async () => {
  const { world, arjun, meera, circle } = family
  await asksForHer()
  const [card] = await cardsOf(meera.call, circle)
  expect(minutesUntil(card?.gathering?.opensAt)).toBeGreaterThan(WAIT - 1)
  expect(await cardsOf(arjun.call, circle)).toEqual([])
  await waitIsOver(world)
  for (const { call } of [meera, arjun]) {
    const [opened] = await cardsOf(call, circle)
    expect(opened?.gathering).toMatchObject({ question: SALT })
    expect(opened?.gathering).not.toHaveProperty('opensAt')
  }
})

it('waits as well when it is put to somebody else, and until then the first one asked notices nothing', async () => {
  const { world, arjun, meera, circle } = family
  const threadId = await asksForHer()
  await waitIsOver(world)
  const hers = await watches(paati.call)
  const his = await watches(arjun.call)
  const second = must(await handOver(meera.call, threadId, paati)).thread
  await world.settle()
  await world.tick()

  expect(minutesUntil(second.turns[0]?.opensAt)).toBeGreaterThan(WAIT - 1)
  expect(await seeGathering(paati.call, second.id)).toEqual(NOT_FOUND)
  expect(await cardsOf(paati.call, circle)).toEqual([])
  expect(await waitedFor(arjun.call, circle, threadId)).toEqual(['Arjun'])
  expect(await hers()).toMatchObject(NOTHING)
  expect(await his()).toMatchObject(NOTHING)
  // One at a time, also while it waits.
  expect(await handOver(meera.call, threadId, family.appa)).toMatchObject({ ok: false })

  await waitIsOver(world)
  expect(await waitedFor(paati.call, circle, second.id)).toEqual(['Kamala'])
  expect(await waitedFor(arjun.call, circle, threadId)).toEqual([])
  expect(await hers()).toMatchObject({ hasNew: true, gone: [] })
})

it('stopping one that was put to somebody else leaves no trace, and the first is waited for again', async () => {
  const { world, arjun, meera, circle } = family
  const threadId = await asksForHer()
  await waitIsOver(world)
  const second = must(await handOver(meera.call, threadId, paati)).thread
  await world.settle()
  must(await meera.call('deleteTurn', { turnId: second.turns[0]?.id ?? '' }))
  await waitIsOver(world)
  expect(await seeGathering(paati.call, second.id)).toEqual(NOT_FOUND)
  for (const { call } of [meera, arjun]) expect(await waitedFor(call, circle, threadId)).toEqual(['Arjun'])
})

it('a question further on in a gathering waits by itself, and hides nothing of what is there', async () => {
  const { world, arjun, meera, circle, childId } = family
  const { thread } = must(await asks(meera.call, circle, arjun, 'Where did you swim?'))
  await world.settle()
  const { id: gatheringId } = must(await seeGathering(meera.call, thread.id))
  const further = must(await asks(meera.call, circle, arjun, SALT, { gatheringId, forChildId: childId })).thread
  await world.settle()
  expect(must(await seeGathering(arjun.call, thread.id)).threads.map(({ id }) => id)).toEqual([thread.id])
  await waitIsOver(world)
  expect(must(await seeGathering(arjun.call, thread.id)).threads.map(({ id }) => id)).toEqual([thread.id, further.id])
})

it('when a side is all that shows the circle a question, both go from open screens with it', async () => {
  const { world, arjun, meera, appa, circle } = family
  const { thread } = must(await asks(meera.call, circle, arjun, 'Where did you swim?'))
  await world.settle()
  const { id: storyId } = await says(arjun.call, thread.id, 'In the river')
  must(await meera.call('confirmSpeaker', { turnId: storyId }))
  await world.settle()
  const { id: sideId } = must(await addSide(paati.call, thread.id, 'And in the well'))
  await world.settle()
  must(await arjun.call('deleteTurn', { turnId: storyId }))
  // Appa still hears the question, because of the side.
  expect(must(await seeGathering(appa.call, thread.id)).threads).toHaveLength(2)
  const hears = await watches(appa.call)
  must(await paati.call('deleteTurn', { turnId: sideId }))
  const changes = await hears()
  expect(await seeGathering(appa.call, thread.id)).toEqual(NOT_FOUND)
  expect(drops(changes, sideId)).toBe(true)
  expect(drops(changes, thread.id)).toBe(true)
})
