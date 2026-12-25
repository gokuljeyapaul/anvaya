import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { eventsIn, hoursPass, repeatEvents, watchEvents, whileEventsFail } from '../support/events'
import { readExif } from '../support/made/hidden'
import { jpeg, readJpeg } from '../support/made/jpeg'
import { deleteMedia, finishMedia, opens, seeMedia, sends, uploads } from '../support/media'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const JPEG = { contentType: 'image/jpeg' }
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/
const A_WORD = /^[a-z_]+$/

describe('events', () => {
  let world: World
  let arjun: Call

  beforeEach(async () => {
    world = await createWorld()
    await watchEvents(world.db)
    arjun = (await newPerson(world, 'Arjun')).call
  })

  const statusOf = async (mediaId: string) => must(await seeMedia(arjun, mediaId)).status
  const catchUp = async (times: number) => {
    for (let i = 0; i < times; i += 1) await world.tick()
  }
  /** Uploads a picture. Gives back its id, and the path of the file. */
  const upload = async (orientation = 6) => {
    const before = new Set(world.files.stored)
    const mediaId = await uploads(world, arjun, jpeg({ orientation }), JPEG)
    const path = [...world.files.stored].find((one) => !before.has(one)) ?? ''
    return { mediaId, path }
  }

  it('hold only ids, and one is enough for each thing', async () => {
    const { mediaId } = await upload()
    expect(await eventsIn(world.db)).toEqual([])
    must(await finishMedia(arjun, mediaId))
    must(await finishMedia(arjun, mediaId))

    const events = await eventsIn(world.db)
    expect(events).toHaveLength(1)
    expect(JSON.stringify(events)).toContain(mediaId)
    const words: string[] = []
    JSON.stringify(events, (_key, value: unknown) => {
      if (typeof value === 'string') words.push(value)
      return value
    })
    const isPlain = (word: string) => UUID.test(word) || A_WORD.test(word) || !Number.isNaN(Date.parse(word))
    expect(words.filter((word) => !isPlain(word))).toEqual([])
  })

  it('are saved with the thing itself, or neither is', async () => {
    const { mediaId } = await upload()
    await whileEventsFail(world.db, async () => {
      expect(await finishMedia(arjun, mediaId)).toEqual({ ok: false, error: 'internal' })
    })
    await world.tick()
    expect(await statusOf(mediaId)).toBe('waiting')

    // It was never finished, so finishing it now still works.
    must(await finishMedia(arjun, mediaId))
    await world.settle()
    expect(await statusOf(mediaId)).toBe('ready')
  })

  it('do their work once, even when seen twice', async () => {
    const mediaId = await sends(world, arjun, jpeg(), JPEG)
    const before = await opens(world, arjun, mediaId)
    expect(await eventsIn(world.db)).toHaveLength(1)
    await repeatEvents(world.db)
    await Promise.all([world.tick(), world.tick()])
    // Long enough for something that can't work to be given up on, and reported.
    await catchUp(12)
    await hoursPass(world.db, 2, ['event'])
    await catchUp(12)

    expect(await statusOf(mediaId)).toBe('ready')
    expect(await opens(world, arjun, mediaId)).toEqual(before)
    expect([...world.files.stored]).toHaveLength(1)
    expect(world.files.written).toHaveLength(1)
    expect(world.problems).toEqual([])
  })

  it('do nothing for something deleted in the meantime', async () => {
    const mediaId = await sends(world, arjun, jpeg(), JPEG)
    await repeatEvents(world.db)
    must(await deleteMedia(arjun, mediaId))
    await catchUp(2)
    expect([...world.files.stored]).toEqual([])
    expect(world.problems).toEqual([])
  })

  /** Finishes a picture that storage then can't give back. */
  const stuckOne = async () => {
    const stuck = await upload()
    world.files.afterWriting = () => Promise.reject(new Error(`Could not note ${stuck.path}`))
    must(await finishMedia(arjun, stuck.mediaId))
    await world.settle()
    return stuck
  }

  it('are tried again by the regular catch-up', async () => {
    const { mediaId } = await stuckOne()
    expect(must(await seeMedia(arjun, mediaId))).toMatchObject({ status: 'waiting', url: null })

    world.files.afterWriting = () => Promise.resolve()
    await hoursPass(world.db, 2, ['event'])
    await world.tick()
    expect(await statusOf(mediaId)).toBe('ready')
    expect([...world.files.stored]).toHaveLength(1)
  })

  it('are handled in the order they happened', async () => {
    const all = [await upload(), await upload(), await upload()]
    const order = [2, 0, 1]
    // Nothing can be written yet, so all three are still to be done when it can.
    world.files.afterWriting = () => Promise.reject(new Error('full'))
    for (const i of order) must(await finishMedia(arjun, all[i]?.mediaId ?? ''))
    await world.settle()
    world.files.afterWriting = () => Promise.resolve()
    await hoursPass(world.db, 2, ['event'])
    world.files.looked.length = 0
    await world.tick()

    const paths = all.map(({ path }) => path)
    const looked = [...new Set(world.files.looked)].filter((path) => paths.includes(path))
    expect(looked).toEqual(order.map((i) => paths[i]))
    for (const { mediaId } of all) expect(await statusOf(mediaId)).toBe('ready')
  })

  it('never hold up the ones behind them', async () => {
    const [stuck, fine] = [await upload(3), await upload(6)]
    world.files.afterWriting = async (path) => {
      const written = await world.files.open((await world.files.playLink(path)).url)
      const facts = written && readJpeg(written.bytes).exif
      if (facts && readExif(facts).orientation === 3) throw new Error('full')
    }
    must(await finishMedia(arjun, stuck.mediaId))
    must(await finishMedia(arjun, fine.mediaId))
    await world.settle()
    expect(await statusOf(stuck.mediaId)).toBe('waiting')
    expect(await statusOf(fine.mediaId)).toBe('ready')
  })

  it('stop being tried in the end, and the report says nothing about whose they were', async () => {
    const { mediaId, path } = await stuckOne()
    await catchUp(12)
    await hoursPass(world.db, 2, ['event'])
    await catchUp(12)
    const tries = world.files.written.length
    expect(tries).toBeGreaterThan(1)
    expect(tries).toBeLessThanOrEqual(10)
    await catchUp(5)
    expect(world.files.written).toHaveLength(tries)

    expect(world.problems.length).toBeGreaterThan(0)
    const owner = path.split('/')[0] ?? path
    for (const problem of world.problems) {
      expect(problem).toBeInstanceOf(Error)
      const { message, stack, cause } = problem as Error
      expect([message, stack, String(cause)].join()).not.toContain(owner)
    }
    expect(must(await seeMedia(arjun, mediaId)).url).toBeNull()

    world.files.afterWriting = () => Promise.resolve()
    const next = await sends(world, arjun, jpeg(), JPEG)
    expect(await statusOf(next)).toBe('ready')
  })
})
