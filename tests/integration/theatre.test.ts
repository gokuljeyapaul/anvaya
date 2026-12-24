import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appaJoins, appaTellsAStory, cousinIn, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const NOTHING = { status: 'not_offered', scenes: [] }
const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }

describe('directing a show', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('waits until the story has been read', async () => {
    const { id: turnId } = await storyIn(asked)
    expect(must(await asked.arjun('seeShow', { turnId }))).toEqual({ status: 'waiting', scenes: [] })
  })

  it('lets only Arjun approve, and lets Appa turn it off for good', async () => {
    await world.settle()
    const { id: turnId } = await storyIn(asked)
    must(await asked.arjun('confirmSpeaker', { turnId }))
    const cousin = await cousinIn(world, asked.circle)
    const appa = await appaJoins(world, asked)
    const approve = { turnId, status: 'approved' as const, keepScenes: [0, 1] }
    const off = { turnId, status: 'off' as const, keepScenes: [] }

    expect(await cousin('directShow', approve)).toEqual(HIDDEN)
    expect(await cousin('directShow', off)).toEqual(HIDDEN)
    expect(await appa('directShow', approve)).toEqual(INVALID)

    must(await asked.arjun('directShow', approve))
    must(await asked.arjun('directShow', off))
    expect(must(await cousin('seeShow', { turnId }))).toEqual(NOTHING)
    must(await asked.arjun('directShow', approve))
    expect(must(await cousin('seeShow', { turnId })).status).toBe('approved')

    expect(must(await appa('directShow', off))).toEqual({ status: 'off', scenes: [] })
    expect(must(await cousin('seeShow', { turnId }))).toEqual(NOTHING)
    expect(await asked.arjun('directShow', approve)).toEqual(INVALID)
    expect(must(await asked.arjun('seeShow', { turnId })).status).toBe('off')
  })

  it('refuses to approve nothing, or a scene that is not there', async () => {
    await world.settle()
    const { id: turnId } = await storyIn(asked)
    const approve = (keepScenes: number[]) => asked.arjun('directShow', { turnId, status: 'approved', keepScenes })

    expect(await approve([])).toEqual(INVALID)
    expect(await approve([0, 7])).toEqual(INVALID)
    expect(must(await asked.arjun('seeShow', { turnId })).status).toBe('preview')
  })

  it('refuses to approve a show that was never offered', async () => {
    world.ai.direction = { ...world.ai.direction, mood: 'sad' }
    await world.settle()
    const { id: turnId } = await storyIn(asked)

    expect(await asked.arjun('directShow', { turnId, status: 'approved', keepScenes: [0] })).toEqual(INVALID)
    // Nothing about a sad story's scenes is kept.
    const { rows } = await world.db.query(`select content from derived where kind = 'scenes'`)
    expect(rows).toEqual([{ content: [] }])
  })

  it('never spends money the captions need', async () => {
    const poor = await createWorld({ dailyLimitPaise: 500 })
    const told = await appaTellsAStory(poor)
    // Enough for the transcript, captions and words, but not for the theatre as well.
    poor.ai.prices.readStory = 250
    await poor.settle()

    expect((await storyIn(told)).understanding?.status).toBe('ready')
    expect(poor.ai.calls).not.toContain('direct')
    const { id: turnId } = await storyIn(told)
    expect(must(await told.arjun('seeShow', { turnId })).status).toBe('waiting')
  })
})
