import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { sends } from '../support/media'
import { createMemory, seeMemory } from '../support/memories'
import { arjunStartsACircle, must } from '../support/people'
import { changePost, createPost, deletePost, everyPage, seePost, seePosts, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }

let world: World
let arjun: Call
let circle: Circle
let meera: Someone
beforeEach(async () => {
  world = await createWorld()
  ;({ arjun, circle } = await arjunStartsACircle(world))
  meera = await relativeIn(world, circle, 'Meera')
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

it('a correction leaves alone what it doesn’t name, and can take a date away', async () => {
  const mediaIds = [await sends(world, arjun, jpeg(), { contentType: 'image/jpeg' })]
  const first = must(
    await createPost(arjun, { text: 'Rain', mediaIds, happened: { year: 2020 }, circleIds: [circle.id] }),
  )
  expect(must(await changePost(arjun, first.id, { text: 'Rain at last' }))).toEqual({
    ...first,
    text: 'Rain at last',
    changed: true,
  })
  expect(must(await changePost(arjun, first.id, { happened: null }))).toMatchObject({
    text: 'Rain at last',
    happened: null,
  })
  // A picture can stand without words.
  expect(must(await changePost(arjun, first.id, { text: null }))).toMatchObject({ text: null, media: first.media })
})

it('what is wrong changes nothing', async () => {
  const postId = await writes(arjun, 'Rain', [circle], { happened: { year: 2020 } })
  const before = must(await seePost(arjun, postId))
  for (const wrong of [
    { text: null },
    { text: '   ' },
    { text: 'x'.repeat(5001) },
    { happened: { year: 2021, month: 13 } },
    { text: 'Snow', happened: { year: 2021, day: 3 } },
  ]) {
    expect(await changePost(arjun, postId, wrong), JSON.stringify(wrong).slice(0, 60)).toEqual(INVALID)
  }
  expect(must(await seePost(arjun, postId))).toEqual(before)
})

it('nobody else can, whether they can read it or not, and nobody once it is gone', async () => {
  const postId = await writes(arjun, 'Rain', [circle])
  const { call: stranger } = await newPerson(world, 'Suresh')
  for (const call of [meera.call, stranger]) {
    for (const id of [postId, crypto.randomUUID()]) expect(await changePost(call, id, { text: 'Mine' })).toEqual(HIDDEN)
    expect(await changePost(call, postId, { text: null })).toEqual(HIDDEN)
  }
  must(await deletePost(arjun, postId))
  expect(await changePost(arjun, postId, { text: 'Back' })).toEqual(HIDDEN)
})

it('a memory shows the corrected words too', async () => {
  const id = await writes(arjun, 'The house by the see', [circle])
  const memory = { title: 'The house', things: [{ kind: 'post', id }], circleIds: [circle.id] }
  const { id: memoryId } = must(await createMemory(arjun, memory))
  must(await changePost(arjun, id, { text: 'The house by the sea' }))
  const { things } = must(await seeMemory(meera.call, memoryId))
  expect(things).toMatchObject([{ post: { text: 'The house by the sea', changed: true } }])
})

it('one’s own posts come in pages, the newest first, and nobody else’s among them', async () => {
  for (const n of ['One', 'Two', 'Three']) await writes(arjun, n, n === 'Two' ? [circle] : [])
  await writes(meera.call, 'From Meera', [circle])
  const pages = async (which: object) => {
    const seen = await everyPage((paging) => seePosts(arjun, { ...which, ...paging }) as never, { limit: 1 })
    return seen.map(({ items }) => (items as unknown as { text: string }[]).map(({ text }) => text))
  }
  expect((await pages({})).flat()).toEqual(['Three', 'Two', 'One'])
  expect((await pages({ private: true })).flat()).toEqual(['Three', 'One'])
  expect(await seePosts(world.browser())).toEqual({ ok: false, error: 'sign_in_required' })
})
