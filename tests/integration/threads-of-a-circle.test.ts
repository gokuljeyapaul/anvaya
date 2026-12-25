import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { leaveCircle, newPerson, relativeIn, send } from '../support/circles'
import type { Someone } from '../support/circles'
import type { List, Paged } from '../support/home'
import { appaAnswers, appaJoins, arjunAsksAppa, ask, must, QUESTION, storyIn, appaIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }

let world: World
let asked: Asked
let circle: Circle
let meera: Someone
beforeEach(async () => {
  world = await createWorld()
  asked = await arjunAsksAppa(world)
  ;({ circle } = asked)
  meera = await relativeIn(world, circle, 'Meera')
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

const seeThreads = (call: Call, which: Paged & { waiting?: boolean } = {}, where = circle) =>
  send<List<{ id: string }>>(call, 'seeThreads', { circleId: where.id, ...which })
const threads = async (call: Call, which = {}) => must(await seeThreads(call, which)).items.map(({ id }) => id)
const waiting = (call: Call) => threads(call, { waiting: true })

it('a question that waits is listed only for whoever asked it and whoever was asked', async () => {
  const appa = await appaJoins(world, asked)
  for (const call of [asked.arjun, appa]) {
    expect([await threads(call), await waiting(call)]).toEqual([[asked.thread.id], [asked.thread.id]])
  }
  expect([await threads(meera.call), await waiting(meera.call)]).toEqual([[], []])
})

it('a story is listed for the rest of the circle once it is known to be his, and waits no more', async () => {
  await appaAnswers(world, asked.linkUrl)
  expect([await threads(asked.arjun), await waiting(asked.arjun)]).toEqual([[asked.thread.id], []])
  expect(await threads(meera.call)).toEqual([])

  must(await asked.arjun('confirmSpeaker', { turnId: (await storyIn(asked)).id }))
  expect([await threads(meera.call), await waiting(meera.call)]).toEqual([[asked.thread.id], []])
  // What is listed can be opened, and nothing else is.
  must(await meera.call('seeThread', { threadId: asked.thread.id }))
})

it('each circle lists its own, and nothing to somebody outside', async () => {
  const other = must(await asked.arjun('startCircle', { name: 'Others' }))
  expect(must(await seeThreads(asked.arjun, {}, other))).toEqual({ items: [], next: null })
  const suresh = await newPerson(world, 'Suresh')
  for (const which of [{}, { waiting: true }]) {
    expect(await seeThreads(suresh.call, which)).toEqual(HIDDEN)
    expect(await seeThreads(suresh.call, which, { ...circle, id: crypto.randomUUID() as Circle['id'] })).toEqual(HIDDEN)
  }
  must(await leaveCircle(meera.call, circle))
  expect(await seeThreads(meera.call)).toEqual(HIDDEN)
})

it('they come in pages, the newest first, with each once', async () => {
  const question = { circleId: circle.id, tellerId: appaIn(asked.circle), question: QUESTION, withoutJoining: false }
  const later = [must(await ask(asked.arjun, question)).thread.id, must(await ask(asked.arjun, question)).thread.id]
  const seen: string[] = []
  let before: string | null = null
  do {
    const page: List<{ id: string }> = must(
      await seeThreads(asked.arjun, { limit: 1, waiting: true, ...(before !== null && { before }) }),
    )
    seen.push(...page.items.map(({ id }) => id))
    before = page.next
  } while (before !== null && seen.length < 10)
  expect(seen).toEqual([...later.toReversed(), asked.thread.id])
})
