import { describe, expect, it } from 'vitest'
import { appaAnswers, appaTellsAStory, must, storyIn } from '../support/people'
import { createWorld } from '../support/world'

describe('4. Understand the story', () => {
  it('4.1 The original plays even if every AI step fails.', async () => {
    const world = await createWorld()
    for (const step of ['transcribe', 'translate', 'transliterate', 'suggest', 'read_aloud']) world.ai.broken.add(step)

    const asked = await appaTellsAStory(world)
    for (let i = 0; i < 4; i += 1) await world.tick()

    const story = await storyIn(asked)
    expect(story.understanding).toMatchObject({ status: 'failed', transcript: null })
    expect(must(await asked.arjun('play', { turnId: story.id })).url).toContain(asked.thread.tellerId)
    // Each failure is reported, without a word of the story.
    expect(world.problems.length).toBeGreaterThan(0)
    expect(world.problems.map(String).join()).not.toContain('பல்')
  })

  it('4.2 No paid call is made after the daily limit is reached.', async () => {
    const world = await createWorld({ dailyLimitPaise: 500 })

    const first = await appaTellsAStory(world)
    await world.settle()
    expect((await storyIn(first)).understanding?.status).toBe('ready')

    await world.db.exec('update spending set paise = 500')
    const before = world.ai.calls.length
    const again = {
      circleId: first.circle.id,
      tellerId: first.thread.tellerId,
      question: { kind: 'text', text: 'More?' },
    } as const
    const { thread, linkUrl } = must(await first.arjun('ask', again))
    await appaAnswers(world, linkUrl, true)
    await world.settle()
    await world.tick()

    expect(world.ai.calls).toHaveLength(before)
    const second = await storyIn({ ...first, thread })
    expect(second.understanding?.status).toBe('daily_limit')
    must(await first.arjun('play', { turnId: second.id }))

    // The next day there is room again.
    await world.db.exec(`update spending set day = day - 1`)
    await world.tick()
    expect((await storyIn({ ...first, thread })).understanding?.status).toBe('ready')
    expect(world.problems).toEqual([])
  })
})
