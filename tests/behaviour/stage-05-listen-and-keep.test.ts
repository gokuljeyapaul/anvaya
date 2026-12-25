import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPartPlayer } from '../../web/src/listening/play-part'
import { createFakePlayer } from '../support/player'
import { appaTellsAStory, cousinIn, must, storyIn } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { ourWords } from '../support/words'

const HIDDEN = { ok: false, error: 'not_found' }

describe('5. Listen and keep', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    vi.useRealTimers()
    expect(world.problems).toEqual([])
  })

  it("5.1 Only Arjun can hear the story until he confirms it's Appa.", async () => {
    const asked = await appaTellsAStory(world)
    const story = await storyIn(asked)
    const cousin = await cousinIn(world, asked.circle)

    must(await asked.arjun('play', { turnId: story.id }))
    expect(await cousin('play', { turnId: story.id })).toEqual(HIDDEN)
    expect(await cousin('seeThread', { threadId: asked.thread.id })).toEqual(HIDDEN)
    expect(await cousin('confirmSpeaker', { turnId: story.id })).toEqual(HIDDEN)

    const confirmed = must(await asked.arjun('confirmSpeaker', { turnId: story.id }))

    expect(confirmed).toMatchObject({ id: story.id, speakerConfirmed: true })
    must(await cousin('play', { turnId: story.id }))
    const seen = must(await cousin('seeThread', { threadId: asked.thread.id }))
    expect(seen.turns.map((turn) => turn.kind)).toEqual(['question', 'story'])
  })

  it("5.2 Tapping a word plays it in Appa's own voice.", async () => {
    const asked = await appaTellsAStory(world)
    await world.settle()
    const story = await storyIn(asked)
    const tapped = story.understanding?.transcript?.words[1]
    if (!tapped) throw new Error('There is no word to tap')

    const kept = must(await asked.arjun('keepWord', { turnId: story.id, word: 1 }))
    const { items: words } = must(await ourWords(asked.arjun, asked.circle))

    expect(words).toEqual([kept])
    expect(kept).toMatchObject({ turnId: story.id, text: 'பல்', meaning: 'tooth', ...times(tapped) })
    // The sound comes from the original recording, never from a made voice.
    expect(must(await asked.arjun('play', { turnId: kept.turnId })).url).toContain(asked.thread.tellerId)

    vi.useFakeTimers()
    const player = createFakePlayer()
    await createPartPlayer(player)(kept)
    await vi.advanceTimersByTimeAsync(5000)
    expect(player.heard[0]?.[0]).toBe(tapped.startMs)
    expect(Math.abs((player.heard[0]?.[1] ?? 0) - tapped.endMs)).toBeLessThan(40)
  })
})

function times({ startMs, endMs }: { startMs: number; endMs: number }) {
  return { startMs, endMs }
}
