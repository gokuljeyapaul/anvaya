import type { NewsItem } from '@anvaya/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, relativeIn, send, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { seeCircles, seeNews } from '../support/home'
import { appaJoins, appaTellsAStory, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }

let world: World
let asked: Asked
let meera: Someone
beforeEach(async () => {
  world = await createWorld()
  asked = await appaTellsAStory(world)
  must(await asked.arjun('confirmSpeaker', { turnId: (await storyIn(asked)).id }))
  meera = await relativeIn(world, asked.circle, 'Meera')
})

const hears = (call: Call) => send<object>(call, 'markHeard', { threadId: asked.thread.id })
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
  const kavya = await relativeIn(world, asked.circle, 'Kavya')
  // Also when there is nothing new.
  for (let time = 0; time < 2; time += 1) must(await hears(meera.call))
  expect(must(await seeNews(meera.call))).toEqual({ items: [], next: null })
  expect(must(await seeNews(kavya.call)).items).not.toEqual([])
  // The story itself stays where it was.
  must(await meera.call('seeThread', { threadId: asked.thread.id }))

  const appa = await appaJoins(world, asked)
  must(await hears(appa))
  expect(must(await seeNews(appa)).items).toEqual([])
  await says('And then?')
  expect(must(await seeNews(appa)).items).toMatchObject([{ kind: 'reply', from: 'Arjun' }])
})

it('and circles are only ever one’s own', async () => {
  const suresh = await newPerson(world, 'Suresh')
  const others = must(await startAlone(suresh.call, 'Others'))
  expect(must(await seeCircles(suresh.call)).items.map(({ id }) => id)).toEqual([others.id])
  expect(must(await seeNews(suresh.call))).toEqual({ items: [], next: null })
  expect(await hears(suresh.call)).toEqual(HIDDEN)
  for (const see of [seeCircles, seeNews]) {
    expect(await see(world.browser())).toEqual({ ok: false, error: 'sign_in_required' })
  }
})
