import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, relativeIn, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { daysPass, hearsThread, markHeard, seeCircles, seeNews } from '../support/home'
import type { NewsItem } from '../support/home'
import { appaJoins, appaTellsAStory, ask, must, QUESTION, storyIn, arjunIn } from '../support/people'
import type { Asked } from '../support/people'
import { seeTimeline } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }

let world: World
let asked: Asked
let meera: Someone
let kavya: Someone
beforeEach(async () => {
  world = await createWorld()
  asked = await appaTellsAStory(world)
  // They are there before the circle can hear it, so it is new to them.
  meera = await relativeIn(world, asked.circle, 'Meera')
  kavya = await relativeIn(world, asked.circle, 'Kavya')
  must(await asked.arjun('confirmSpeaker', { turnId: (await storyIn(asked)).id }))
})

const hears = (call: Call) => hearsThread(call, asked.thread.id)
const says = async (text: string) =>
  must(await asked.arjun('reply', { threadId: asked.thread.id, said: { kind: 'text', text } }))

it('comes in pages, with each thing once', async () => {
  const appa = await appaJoins(world, asked)
  for (const text of ['One', 'Two', 'Three']) await says(text)
  const all = must(await seeNews(appa))
  expect(all.next).toBeNull()
  expect(all.items.length).toBeGreaterThan(3)

  const seen: NewsItem[] = []
  let before: string | undefined
  do {
    const { items, next } = must(await seeNews(appa, { limit: 1, ...(before !== undefined && { before }) }))
    expect(items).toHaveLength(1)
    seen.push(...items)
    before = next ?? undefined
  } while (before !== undefined && seen.length < 20)
  expect(seen).toEqual(all.items)
})

it('is gone once it is heard, for whoever heard it, until there is more', async () => {
  // Also when there is nothing new.
  for (let time = 0; time < 2; time += 1) await hears(meera.call)
  expect(must(await seeNews(meera.call))).toEqual({ items: [], next: null })
  expect(must(await seeNews(kavya.call)).items).not.toEqual([])
  // The story itself stays where it was.
  must(await meera.call('seeThread', { threadId: asked.thread.id }))

  const appa = await appaJoins(world, asked)
  await hears(appa)
  expect(must(await seeNews(appa)).items).toEqual([])
  await says('And then?')
  expect(must(await seeNews(appa)).items).toMatchObject([
    { kind: 'reply', from: { personId: arjunIn(asked.circle), name: 'Arjun' } },
  ])
})

it('and circles are only ever one’s own', async () => {
  const suresh = await newPerson(world, 'Suresh')
  const others = must(await startAlone(suresh.call, 'Others'))
  expect(must(await seeCircles(suresh.call)).items.map(({ id }) => id)).toEqual([others.id])
  expect(must(await seeNews(suresh.call))).toEqual({ items: [], next: null })
  expect(await markHeard(suresh.call, asked.thread.id, (await storyIn(asked)).id)).toEqual(HIDDEN)
  for (const see of [seeCircles, seeNews]) {
    expect(await see(world.browser())).toEqual({ ok: false, error: 'sign_in_required' })
  }
})

it('comes in the order and with the dates of one’s timeline', async () => {
  const { arjun, circle } = asked
  // Two more questions. The one that was answered first is confirmed last.
  const kamala = await relativeIn(world, circle, 'Kamala')
  const stories: string[] = []
  for (const text of ['You hid the key.', 'You ate the jam.']) {
    const question = { circleId: circle.id, tellerId: kamala.id, question: QUESTION, withoutJoining: false }
    const { thread } = must(await ask(arjun, question))
    stories.push(must(await kamala.call('reply', { threadId: thread.id, said: { kind: 'text', text } })).id)
    await daysPass(world, 2)
  }
  for (const turnId of stories.toReversed()) must(await arjun('confirmSpeaker', { turnId }))

  const timeline = must(await seeTimeline(meera.call)).items.map(({ gathering, arrivedAt }) => [
    gathering?.latest.turnId,
    arrivedAt,
  ])
  expect(timeline).toHaveLength(3)
  const { items } = must(await seeNews(meera.call))
  expect(items).toHaveLength(6)
  const told = items.filter(({ kind }) => kind === 'story')
  expect(told.map(({ turnId, arrivedAt }) => [turnId, arrivedAt])).toEqual(timeline)
  const first = must(await seeNews(meera.call, { limit: 3 }))
  const rest = must(await seeNews(meera.call, { limit: 3, before: first.next ?? '' }))
  expect([...first.items, ...rest.items]).toEqual(items)
})

describe('hearing some of a thread', () => {
  const isNewTo = async (call: Call) => must(await seeNews(call)).items.map(({ turnId }) => turnId)

  it('leaves what came after it new, and never brings anything back', async () => {
    const appa = await appaJoins(world, asked)
    const [one, two, three] = [await says('One'), await says('Two'), await says('Three')]
    const upTo = async ({ id }: { id: string }) => must(await markHeard(appa, asked.thread.id, id))
    await upTo(two)
    expect(await isNewTo(appa)).toEqual([three.id])
    // The other phone is slower, and says so only now.
    await upTo(one)
    expect(await isNewTo(appa)).toEqual([three.id])
    await upTo(three)
    expect(await isNewTo(appa)).toEqual([])
  })

  it('goes by when it reached them: after the question, the story it brought is still new', async () => {
    const { turns } = must(await meera.call('seeThread', { threadId: asked.thread.id }))
    must(await markHeard(meera.call, asked.thread.id, turns[0]?.id ?? ''))
    expect(await isNewTo(meera.call)).toEqual([(await storyIn(asked)).id])
  })

  it('takes only what they can hear in that very thread, and never says more', async () => {
    const hidden = await says('Only for Appa')
    const question = { circleId: asked.circle.id, tellerId: meera.id, question: QUESTION, withoutJoining: false }
    const { turns } = must(await ask(asked.arjun, question)).thread
    const before = await isNewTo(meera.call)
    expect(before).toHaveLength(3)
    for (const turnId of [hidden.id, turns[0]?.id ?? '', crypto.randomUUID()]) {
      expect(await markHeard(meera.call, asked.thread.id, turnId)).toEqual({ ok: false, error: 'invalid_request' })
    }
    expect(await isNewTo(meera.call)).toEqual(before)
  })
})
