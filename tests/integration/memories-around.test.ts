import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASSWORD, relativeIn, setRole, startAlone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { aFamily } from '../support/family'
import type { Family } from '../support/family'
import { clearedIn, daysPass, everything } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { opens, sends } from '../support/media'
import {
  createMemory,
  deleteMemory,
  memoriesOf,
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
import { seeCircleTimeline, sees, seesIn, seeTimeline, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const JPEG = { contentType: 'image/jpeg' }
let world: World
let family: Family

beforeEach(async () => {
  world = await createWorld()
  family = await aFamily(world)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

/** Arjun's, with a picture of his own, Meera's post and Appa's story. */
async function summer(...circles: Family['circle'][]) {
  const { arjun, postId, storyId } = family
  const mediaId = await sends(world, arjun, jpeg(), JPEG)
  const things = [put('media', mediaId), put('post', postId), put('turn', storyId)]
  const circleIds = circles.map(({ id }) => id)
  const memory = { title: 'Summer of 96', happened: { year: 1996 }, things, circleIds }
  return { id: must(await createMemory(arjun, memory)).id, mediaId, things }
}

describe('on a timeline, a memory', () => {
  it('is one entry, under the same rules as a post', async () => {
    const { arjun, meera, circle, cousins, threadId, storyId } = family
    const { id } = await summer()
    const [own] = must(await seeTimeline(arjun)).items
    expect(own).toMatchObject({ id, kind: 'memory', private: true, circles: [], post: null, turn: null })
    expect(memoriesOf(must(await seeTimeline(meera.call)))).toEqual([])

    for (const home of [circle, cousins]) must(await shareMemory(arjun, id, home))
    const page = must(await seeTimeline(meera.call))
    const [entry, ...others] = memoriesOf(page)
    expect(others).toEqual([])
    expect(page.items[0]?.id).toBe(id)
    expect(entry).toMatchObject({ happened: { year: 1996 }, from: { name: 'Arjun' }, private: false })
    expect(entry?.circles.map(({ name }) => name).toSorted()).toEqual([circle.name, cousins.name].toSorted())
    expect(entry?.memory).toMatchObject({ id, title: 'Summer of 96', circles: null, createdAt: null })
    expect(entry?.memory).not.toHaveProperty('things')
    expect(memoriesOf(must(await seeCircleTimeline(meera.call, circle)))).toHaveLength(1)
    expect(must(await seeTimeline(meera.call, { order: 'happened' })).items.map((one) => one.id)).toContain(id)
    const story = must(await seeMemory(meera.call, id)).things.at(-1)
    expect(story).toMatchObject({ kind: 'turn', turn: { threadId, turnId: storyId }, post: null })

    must(await unshareMemory(arjun, id, circle))
    expect(await seesIn(meera.call, circle)).not.toContain('memory')
    expect(await seesIn(meera.call, cousins)).toContain('memory')
    must(await deleteMemory(arjun, id))
    for (const call of [arjun, meera.call]) expect(await sees(call)).not.toContain('memory')
  })
})

describe('when something closes', () => {
  it('an account takes its memories and their files, and its things leave the memories of others', async () => {
    const { arjun, meera, circle } = family
    must(await setRole(arjun, circle, meera.id, 'core'))
    const { id, mediaId, things } = await summer(circle)
    const picture = await sends(world, meera.call, jpeg(), JPEG)
    const hers = { title: 'A quiet year', things: [put('media', picture)], circleIds: [circle.id] }
    must(await createMemory(meera.call, hers))
    must(await closeAccount(meera.call, { password: PASSWORD }))
    await world.settle()

    expect(titles(must(await seeCircleMemories(arjun, circle)))).toEqual(['Summer of 96'])
    const seen = must(await seeMemory(arjun, id))
    expect(putsIn(seen)).toEqual([things[0], things[2]])
    expect(must(await seeMemory(family.appa, id)).someForOthers).toBe(false)
    expect(await opens(world, arjun, mediaId)).not.toBeNull()
    const left = JSON.stringify(await everything(world))
    for (const gone of ['A quiet year', picture]) expect(left).not.toContain(gone)
    expect([...world.files.stored].filter((path) => path.startsWith(meera.id))).toEqual([])
  })

  it('a circle takes its stories, and leaves the memory with its owner and other circles', async () => {
    const { arjun, meera, appa, circle, cousins } = family
    const { id, mediaId, things } = await summer(circle, cousins)
    must(await closeCircle(arjun, circle, circle.name))
    await world.settle()
    const mine = must(await seeMemory(arjun, id))
    expect(mine).toMatchObject({ title: 'Summer of 96', circles: [cousins.id], someForOthers: false })
    // Meera's post is still shared with the cousins.
    for (const call of [arjun, meera.call]) expect(putsIn(must(await seeMemory(call, id)))).toEqual(things.slice(0, 2))
    expect(await opens(world, meera.call, mediaId)).not.toBeNull()
    expect(await seeMemory(appa, id)).toEqual({ ok: false, error: 'not_found' })
  })
})

it('keeps its files through the nightly clean-up, and one that is lost is only counted', async () => {
  const { arjun, circle } = family
  const { id, mediaId } = await summer(circle)
  await daysPass(world, 60)
  const shown = await world.cleanUp({ confirm: false })
  expect(clearedIn(shown)).not.toContain('unusedUploads')
  expect(clearedIn(shown)).not.toContain('lostFiles')
  await world.cleanUp()
  expect(await opens(world, arjun, mediaId)).not.toBeNull()

  const { rows } = await world.db.query<{ path: string }>('select path from media where id = $1', [mediaId])
  await world.files.vanish(rows[0]?.path ?? '')
  expect(await world.cleanUp()).toMatchObject({ missingFiles: 1 })
  expect(must(await seeMemory(arjun, id)).title).toBe('Summer of 96')
})

it('takes as many queries for many memories, and many things, as for few', async () => {
  const { arjun, meera, circle } = family
  const make = async (posts: number) => {
    const { things } = await summer(circle)
    // Each thing has one place, so only what isn't a file can be used again.
    const more = [...things.slice(1)]
    for (let i = 0; i < posts; i += 1) {
      const mediaIds = [await sends(world, arjun, jpeg(), JPEG)]
      more.push(put('post', await writes(arjun, 'A day', [circle], { mediaIds })))
      more.push(put('media', await sends(world, arjun, jpeg(), JPEG)))
    }
    return must(await createMemory(arjun, { title: 'Days', things: more, circleIds: [circle.id] })).id
  }
  const count = async (id: string) => {
    // What was just shared is still being looked at.
    await world.settle()
    const counts: number[] = []
    const looks = [
      () => seeMemory(meera.call, id),
      () => seeMemories(arjun),
      () => seeCircleMemories(meera.call, circle),
      () => seeTimeline(meera.call, { limit: 50 }),
      () => seeCircleTimeline(meera.call, circle, { limit: 50 }),
    ]
    for (const look of looks) {
      const before = world.queries.length
      must<unknown>(await look())
      counts.push(world.queries.length - before)
    }
    return counts
  }
  const few = await make(1)
  // Anything done only once, ever, is done by now.
  await count(few)
  const small = await count(few)
  for (let i = 0; i < 3; i += 1) await make(1)
  const home = must(await startAlone(arjun, 'Neighbours'))
  await relativeIn(world, home, 'Kavya')
  expect(await count(await make(5))).toEqual(small)
}, 30_000)
