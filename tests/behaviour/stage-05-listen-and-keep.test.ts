import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPartPlayer } from '../../web/src/listening/play-part'
import { createFakePlayer } from '../support/player'
import { appaTellsAStory, cousinIn, must, storyIn, appaIn } from '../support/people'
import { newPerson, relativeIn, setRole, startAlone } from '../support/circles'
import { asks, renames, seeThread, tells, titleFor } from '../support/conversations'
import { joins } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { letWordGo, ourWords } from '../support/words'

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
    await world.settle()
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
    expect(must(await asked.arjun('play', { turnId: kept.turnId })).url).toContain(appaIn(asked.circle))

    vi.useFakeTimers()
    const player = createFakePlayer()
    await createPartPlayer(player)(kept)
    await vi.advanceTimersByTimeAsync(5000)
    expect(player.heard[0]?.[0]).toBe(tapped.startMs)
    expect(Math.abs((player.heard[0]?.[1] ?? 0) - tapped.endMs)).toBeLessThan(40)
  })
  it('5.3 Whoever kept a word can let it go.', async () => {
    const asked = await appaTellsAStory(world)
    await world.settle()
    const { id: turnId } = await storyIn(asked)
    must(await asked.arjun('confirmSpeaker', { turnId }))
    const meera = await cousinIn(world, asked.circle)
    const { id } = must(await asked.arjun('keepWord', { turnId, word: 1 }))

    expect(must(await ourWords(meera, asked.circle)).items).toMatchObject([{ id, mine: false }])
    expect(await letWordGo(meera, id)).toEqual(HIDDEN)
    expect(must(await ourWords(asked.arjun, asked.circle)).items).toMatchObject([{ id, mine: true }])

    must(await letWordGo(asked.arjun, id))
    for (const call of [asked.arjun, meera]) expect(must(await ourWords(call, asked.circle)).items).toEqual([])
    // The story it came from is as it was.
    must(await asked.arjun('play', { turnId }))
  })

  it('5.4 Either of the two talking can give their conversation a title, change it and take it away. Whoever may hear something in it reads the title, once it was checked.', async () => {
    const [meera, appa] = [await newPerson(world, 'Meera'), await newPerson(world, 'Raman')]
    const circle = must(await startAlone(meera.call, 'Raman family'))
    await joins(world, circle, appa)
    const [kavya, ravi] = [await relativeIn(world, circle, 'Kavya'), await relativeIn(world, circle, 'Ravi')]
    must(await setRole(meera.call, circle, kavya.id, 'core'))
    const thread = await asks(meera, circle, appa)
    await world.settle()

    expect(must(await renames(meera.call, thread, 'By the sea')).title).toBe('By the sea')
    expect(await titleFor(appa.call, thread)).toBe('By the sea')
    // It is still between the two, also for somebody who runs the circle.
    expect(await seeThread(kavya.call, thread)).toEqual(HIDDEN)
    await tells(appa, meera, thread)
    await world.settle()
    must(await renames(appa.call, thread, 'The storm by the sea'))
    await world.settle()
    for (const { call } of [kavya, ravi]) {
      const seen = must(await seeThread(call, thread))
      expect(seen.title).toBe('The storm by the sea')
      expect(seen).not.toHaveProperty('changedAt')
      expect(must(await call('seeThreads', { circleId: circle.id })).items[0]?.title).toBe('The storm by the sea')
      expect(await renames(call, thread, 'Mine')).toEqual(HIDDEN)
    }

    const { changedAt = '' } = must(await seeThread(meera.call, thread))
    must(await renames(appa.call, thread, null))
    expect(await renames(meera.call, thread, 'By the sea', changedAt)).toEqual({ ok: false, error: 'look_again' })
    for (const { call } of [meera, appa, ravi]) expect(must(await seeThread(call, thread))).not.toHaveProperty('title')
  })
})

function times({ startMs, endMs }: { startMs: number; endMs: number }) {
  return { startMs, endMs }
}
