import { contract } from '@anvaya/shared'
import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newPerson, relativeIn, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { everything } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { deleteMedia, opens, seeMedia, sends, uploads } from '../support/media'
import {
  changeMemory,
  createMemory,
  deleteMemory,
  put,
  putsIn,
  seeCircleMemories,
  seeMemories,
  seeMemory,
  shareMemory,
  titles,
  unshareMemory,
} from '../support/memories'
import { must } from '../support/people'
import { createPost, everyPage, seePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const JPEG = { contentType: 'image/jpeg' }

const mine = (action: string) => ({ who: 'member', action, thing: 'memory' })
it.each([
  ['createMemory', 'POST', '/memories', { who: 'signed_in' }],
  ['seeMemories', 'GET', '/memories', { who: 'signed_in' }],
  ['seeMemory', 'GET', '/memories/:memoryId', mine('see_memory')],
  ['changeMemory', 'PUT', '/memories/:memoryId', mine('change_memory')],
  ['deleteMemory', 'DELETE', '/memories/:memoryId', mine('change_memory')],
  ['shareMemory', 'PUT', '/memories/:memoryId/circles/:circleId', mine('change_memory')],
  ['unshareMemory', 'DELETE', '/memories/:memoryId/circles/:circleId', mine('change_memory')],
  ['seeCircleMemories', 'GET', '/circles/:circleId/memories', { who: 'member', action: 'see_circle' }],
])('offers %s at %s %s', (name, method, path, access) => {
  expect(new Map<string, unknown>(Object.entries(contract)).get(name)).toMatchObject({ method, path, access })
})

describe('a memory', () => {
  let world: World
  let arjun: Someone
  let meera: Someone
  let circle: Circle

  beforeEach(async () => {
    world = await createWorld()
    arjun = await newPerson(world, 'Arjun')
    circle = must(await startAlone(arjun.call, 'Raman family'))
    meera = await relativeIn(world, circle, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const picture = () => sends(world, arjun.call, jpeg(), JPEG)

  it('comes back as it was made, in its order, and only its owner is told where and when', async () => {
    const things = [
      put('media', await picture()),
      put('post', await writes(arjun.call, 'The beach', [circle])),
      put('media', await picture()),
    ]
    const wanted = { title: ' Summer \n', text: ' We were small. ', happened: { year: 1996, month: 5 }, things }
    const memory = must(await createMemory(arjun.call, { ...wanted, circleIds: [circle.id] }))
    expect(memory).toMatchObject({
      owner: { personId: arjun.id, name: 'Arjun' },
      title: 'Summer',
      text: 'We were small.',
      happened: { year: 1996, month: 5 },
      circles: [circle.id],
      someForOthers: false,
    })
    expect(putsIn(memory)).toEqual(things)
    expect(memory.things[0]).toMatchObject({ media: { kind: 'picture', status: 'ready' }, post: null, letter: null })
    expect(memory.things[1]?.post).toEqual(must(await seePost(arjun.call, things[1]?.id ?? '')))
    expect(must(await seeMemory(arjun.call, memory.id))).toEqual(memory)

    const seen = must(await seeMemory(meera.call, memory.id))
    expect(seen).toMatchObject({ title: 'Summer', circles: null, createdAt: null, someForOthers: false })
    expect(putsIn(seen)).toEqual(things)
    expect(seen.things[1]?.post).toMatchObject({ circles: null, createdAt: null })
  })

  it('is changed as a whole: its words, its things and their order', async () => {
    const [first, second, third] = [await picture(), await picture(), await picture()]
    const media = (...ids: string[]) => ids.map((id) => put('media', id))
    const { id } = must(await createMemory(arjun.call, { title: 'Summer', text: 'Old', things: media(first, second) }))
    must(await shareMemory(arjun.call, id, circle))
    const change = { title: 'Summers', happened: { year: 1996 }, things: media(third, first) }
    expect(must(await changeMemory(arjun.call, id, change))).toMatchObject({ circles: [circle.id] })
    const seen = must(await seeMemory(meera.call, id))
    expect(seen).toMatchObject({ title: 'Summers', text: null, happened: { year: 1996 } })
    expect(putsIn(seen)).toEqual(media(third, first))
    // It had no other place, so it is gone, like a profile picture that was replaced.
    expect(await seeMedia(arjun.call, second)).toEqual(HIDDEN)
    await world.settle()
    expect(world.files.stored.size).toBe(2)
  })

  it('holds up to 100 things, or none', async () => {
    const things = await Promise.all(
      Array.from({ length: 101 }, async (_one, i) => put('post', await writes(arjun.call, `Day ${String(i)}`))),
    )
    expect(await createMemory(arjun.call, { title: 'All', things })).toEqual(INVALID)
    const memory = must(await createMemory(arjun.call, { title: 'All', things: things.slice(1).toReversed() }))
    expect(putsIn(must(await seeMemory(arjun.call, memory.id)))).toEqual(things.slice(1).toReversed())
    expect(await changeMemory(arjun.call, memory.id, { title: 'All', things })).toEqual(INVALID)
    expect(must(await changeMemory(arjun.call, memory.id, { title: 'All' })).things).toEqual([])
  }, 30_000)

  it('refuses what is wrong, and changes nothing', async () => {
    const used = await picture()
    must(await createPost(arjun.call, { text: 'Look', mediaIds: [used] }))
    const placed = await picture()
    const other = must(await createMemory(arjun.call, { title: 'Other', things: [put('media', placed)] }))
    const theirs = await sends(world, meera.call, jpeg(), JPEG)
    const unsent = await uploads(world, arjun.call, jpeg(), JPEG)
    const post = put('post', await writes(arjun.call, 'Once'))
    const secret = await writes(meera.call, 'Only for me')
    const before = must(await createMemory(arjun.call, { title: 'Summer', things: [post] }))

    const wrong: object[] = [
      { title: ' ' },
      { title: 'x'.repeat(201) },
      { title: 'Summer', text: 'x'.repeat(5001) },
      { title: 'Summer', happened: { year: 1996, month: 2, day: 30 } },
      { title: 'Summer', happened: { year: new Date().getUTCFullYear() + 2 } },
      { title: 'Summer', things: [post, post] },
      ...[used, placed, theirs, unsent].map((id) => ({ title: 'Summer', things: [put('media', id)] })),
      { title: 'Summer', things: [post, put('post', secret)] },
      { title: 'Summer', things: [put('turn', post.id)] },
      { title: 'Summer', things: [put('letter', crypto.randomUUID())] },
    ]
    for (const one of wrong) {
      expect(await createMemory(arjun.call, one), JSON.stringify(one).slice(0, 90)).toEqual(INVALID)
      expect(await changeMemory(arjun.call, before.id, one), JSON.stringify(one).slice(0, 90)).toEqual(INVALID)
    }
    const elsewhere = must(await startAlone(meera.call, 'Neighbours'))
    expect(await createMemory(arjun.call, { title: 'Summer', circleIds: [elsewhere.id] })).toEqual(INVALID)
    expect(await shareMemory(arjun.call, before.id, elsewhere)).toEqual(INVALID)
    expect(must(await seeMemory(arjun.call, before.id))).toEqual(before)
    expect(titles(must(await seeMemories(arjun.call)))).toEqual(['Summer', 'Other'])
    expect(putsIn(must(await seeMemory(arjun.call, other.id)))).toEqual([put('media', placed)])
  })

  it('belongs to its owner: everyone else can only look', async () => {
    const { id } = must(await createMemory(meera.call, { title: 'Mine', circleIds: [circle.id] }))
    const cousins = must(await startAlone(arjun.call, 'Cousins'))
    must(await seeMemory(arjun.call, id))
    expect(await changeMemory(arjun.call, id, { title: 'Ours' })).toEqual(HIDDEN)
    expect(await deleteMemory(arjun.call, id)).toEqual(HIDDEN)
    expect(await shareMemory(arjun.call, id, cousins)).toEqual(HIDDEN)
    expect(await unshareMemory(arjun.call, id, circle)).toEqual(HIDDEN)
    expect(await seeMemory(arjun.call, crypto.randomUUID())).toEqual(HIDDEN)
    expect(await seeMemory(world.browser(), id)).toEqual({ ok: false, error: 'sign_in_required' })
    expect(must(await seeMemory(meera.call, id)).title).toBe('Mine')
  })

  it('is deleted with its own files, and leaves what belongs elsewhere', async () => {
    const mediaId = await picture()
    const postId = await writes(arjun.call, 'The beach', [circle])
    const things = [put('media', mediaId), put('post', postId)]
    const { id } = must(await createMemory(arjun.call, { title: 'Summer of 96', things, circleIds: [circle.id] }))
    must(await deleteMemory(arjun.call, id))
    await world.settle()
    for (const { call } of [arjun, meera]) {
      expect(await seeMemory(call, id)).toEqual(HIDDEN)
      expect(await seeMedia(call, mediaId)).toEqual(HIDDEN)
      must(await seePost(call, postId))
    }
    expect(await deleteMemory(arjun.call, id)).toEqual(HIDDEN)
    expect(world.files.stored.size).toBe(0)
    expect(JSON.stringify(await everything(world))).not.toContain('Summer of 96')
  })

  it('does without a file its owner deletes', async () => {
    const [stays, goes] = [await picture(), await picture()]
    const things = [put('media', goes), put('media', stays)]
    const { id } = must(await createMemory(arjun.call, { title: 'Summer', things, circleIds: [circle.id] }))
    expect(await deleteMedia(meera.call, goes)).toEqual(HIDDEN)
    must(await deleteMedia(arjun.call, goes))
    for (const { call } of [arjun, meera]) {
      const seen = must(await seeMemory(call, id))
      expect(putsIn(seen)).toEqual([put('media', stays)])
      expect(seen.someForOthers).toBe(false)
      expect(await opens(world, call, stays)).not.toBeNull()
    }
  })

  it('is listed for its owner by when it was made, and for a circle by when it was shared', async () => {
    const ids: string[] = []
    for (const title of ['One', 'Two', 'Three']) ids.push(must(await createMemory(arjun.call, { title })).id)
    must(await createMemory(meera.call, { title: 'Hers' }))
    for (const at of [2, 0]) must(await shareMemory(arjun.call, ids[at] ?? '', circle))
    expect(titles(must(await seeMemories(arjun.call)))).toEqual(['Three', 'Two', 'One'])
    // Their own means what they made, not what they were shown.
    expect(titles(must(await seeMemories(meera.call)))).toEqual(['Hers'])
    for (const { call } of [arjun, meera]) {
      expect(titles(must(await seeCircleMemories(call, circle)))).toEqual(['One', 'Three'])
    }
    const [card] = must(await seeCircleMemories(meera.call, circle)).items
    expect(card).toMatchObject({ id: ids[0], circles: null, createdAt: null })
    // Opening one says what is in it.
    expect(card).not.toHaveProperty('things')
    const suresh = await newPerson(world, 'Suresh')
    expect(await seeCircleMemories(suresh.call, circle)).toEqual(HIDDEN)
    expect(await seeMemories(arjun.call, { before: 'nonsense' })).toEqual(INVALID)

    const pages = [
      await everyPage((paging) => seeMemories(arjun.call, paging) as never, { limit: 1 }),
      await everyPage((paging) => seeCircleMemories(meera.call, circle, paging) as never, { limit: 1 }),
    ]
    expect(pages.map((all) => all.map(({ items }) => items.length))).toEqual([
      [1, 1, 1],
      [1, 1],
    ])
  })
})
