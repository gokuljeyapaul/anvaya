import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { allowAi, catchUp, draftWorld, seeDraft, speaks, startDraft, times } from '../support/letter-drafts'
import type { DraftWorld } from '../support/letter-drafts'
import { join, number } from '../support/made/bytes'
import { sends } from '../support/media'
import { appaTellsAStory, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const MB = 1024 * 1024
/** A Worker has 128 MB for everything it does at one moment. Pages are sent twice as big as they are. */
const PAGES_MAX_MB = 25

const chunk = (type: string, content: Uint8Array) => join(number(content.length, 4), type, content, [0, 0, 0, 0])
const page = (mb: number, seed: number) =>
  join(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunk('IHDR', join(number(100, 4), number(100, 4), [8, 2, 0, 0, 0])),
    chunk('IDAT', new Uint8Array(mb * MB).fill(seed)),
    chunk('IEND', new Uint8Array()),
  )

/** How many bytes were read of whole files. A look at the beginning of one is no trouble. */
function readsIn(world: World): { bytes: number } {
  const all = { bytes: 0 }
  const real = world.files.read.bind(world.files)
  world.files.read = async (path, part) => {
    const size = (await world.files.size(path)) ?? 0
    if (!part) all.bytes += size
    return real(path, part)
  }
  return all
}

describe('the pages of a letter', () => {
  let world: DraftWorld
  let call: Call
  const open = async (dailyLimitPaise?: number) => {
    world = await draftWorld(dailyLimitPaise === undefined ? {} : { dailyLimitPaise })
    call = (await newPerson(world, 'Diya')).call
    await allowAi(call)
  }
  beforeEach(() => open())
  const shows = async (...sizes: number[]) => {
    const pages: string[] = []
    for (const [i, mb] of sizes.entries()) {
      pages.push(await sends(world, call, page(mb, i), { kind: 'page', contentType: 'image/png' }))
    }
    return pages
  }

  it('may be 25 MB together, and are read then', async () => {
    const { id } = must(await startDraft(call, await shows(9.9, 9.9, PAGES_MAX_MB - 20)))
    await world.settle()
    await catchUp(world)
    expect(must(await seeDraft(call, id)).status).toBe('ready')
  })

  it('are refused at once when they are more, and nothing is read', async () => {
    const pages = await shows(9.9, 9.9, 5.3)
    const read = readsIn(world)
    expect(await startDraft(call, pages)).toEqual({ ok: false, error: 'file_too_big' })
    await world.settle()
    expect(read.bytes).toBe(0)
    expect(world.helpers.steps).toEqual([])
  })

  it('are not read while there is no money for them', async () => {
    await open(1)
    const pages = await shows(1, 1)
    const read = readsIn(world)
    const { id } = must(await startDraft(call, pages))
    await world.settle()
    await catchUp(world)
    expect(must(await seeDraft(call, id)).status).toBe('daily_limit')
    expect(read.bytes).toBe(0)
    expect(times(world.helpers, 'start_pages')).toBe(0)
  })

  it('nor is a recording to be typed out', async () => {
    await open(1)
    const mediaIds = [await speaks(world, call)]
    const read = readsIn(world)
    must(await startDraft(call, mediaIds))
    await world.settle()
    await catchUp(world)
    expect(read.bytes).toBe(0)
  })
})

describe('a recording that is opened to be sent', () => {
  /** Counts what is opened, and what is closed again by whoever doesn't need it. */
  const watched = (world: World) => {
    const seen = { opened: 0, closed: 0 }
    world.files.read = () => {
      seen.opened += 1
      return Promise.resolve(new ReadableStream({ cancel: () => void (seen.closed += 1) }))
    }
    return seen
  }

  it('is not opened at all while there is no money', async () => {
    const world = await createWorld({ dailyLimitPaise: 1 })
    await appaTellsAStory(world)
    await world.settle()
    const seen = watched(world)
    for (let minute = 0; minute < 5; minute += 1) await world.tick()
    expect(seen.opened).toBe(0)
  })

  it('is closed again when nobody took it', async () => {
    const world = await createWorld()
    world.ai.broken.add('transcribe')
    await appaTellsAStory(world)
    // Sarvam says no before it has read anything.
    await world.tickAlone()
    const seen = watched(world)
    await world.db.exec(`update job set status = 'waiting', attempts = 0, started_at = null, external_id = null`)
    await world.tick()
    expect(seen.opened).toBeGreaterThan(0)
    expect(seen.closed).toBe(seen.opened)
  })
})
