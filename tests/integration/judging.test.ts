import { beforeEach, describe, expect, it } from 'vitest'
import { appaTellsAStory, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World, WorldOptions } from '../support/world'

const NOTHING = { status: 'not_offered', scenes: [] }
/** One minute of listening, two lines, one word and one reading for suggestions. */
const UNDERSTANDING = 49 + 2 * 5 + 1 + 100
const JUDGING = 10
const SCENES = 100

describe('judging a story before its show', () => {
  let world: World
  let asked: Asked

  const tell = async (options?: WorldOptions) => {
    world = await createWorld(options)
    asked = await appaTellsAStory(world)
  }
  beforeEach(() => tell())

  const show = async () => must(await asked.arjun('seeShow', { turnId: (await storyIn(asked)).id }))
  const theatreCalls = () => world.ai.calls.filter((call) => ['judge', 'direct'].includes(call))
  const catchUp = async (times: number) => {
    for (let i = 0; i < times; i += 1) await world.tick()
  }
  const spent = async () => (await world.db.query<{ paise: number }>('select paise from spending')).rows[0]?.paise
  const stillPlays = async () => {
    const story = await storyIn(asked)
    expect(story.understanding?.status).toBe('ready')
    must(await asked.arjun('play', { turnId: story.id }))
  }

  it.each([
    { kind: 'memory', mood: 'gentle' },
    { kind: 'tale', mood: 'gentle' },
  ])('asks for scenes once a $kind is judged $mood, whatever the scenes say about it', async (judged) => {
    world.judge.says = judged
    world.ai.direction = { ...world.ai.direction, kind: 'other', mood: 'sad' }
    await world.settle()

    expect(theatreCalls()).toEqual(['judge', 'direct'])
    expect(await show()).toMatchObject({ status: 'preview', scenes: { length: 2 } })
    expect(await spent()).toBe(UNDERSTANDING + JUDGING + SCENES)
  })

  it.each([
    { kind: 'memory', mood: 'sad' },
    { kind: 'tale', mood: 'unsure' },
    { kind: 'recipe', mood: 'gentle' },
    { kind: 'other', mood: 'gentle' },
    { kind: 'memory', mood: 'mostly gentle' },
  ])('never pays for scenes when a $kind is $mood', async (judged) => {
    world.judge.says = judged
    await world.settle()
    await catchUp(4)

    expect(theatreCalls()).toEqual(['judge'])
    expect(await show()).toEqual(NOTHING)
    expect(await spent()).toBe(UNDERSTANDING + JUDGING)
    await stillPlays()
  })

  it('judges only once, however often the scenes fail', async () => {
    world.ai.broken.add('direct')
    await world.settle()
    // A second opinion could be different, and would be paid for.
    world.judge.says = { kind: 'memory', mood: 'sad' }
    world.ai.broken.clear()
    await world.tick()

    expect(theatreCalls()).toEqual(['judge', 'direct', 'direct'])
    expect((await show()).status).toBe('preview')
  })

  it('offers no show until the judging works, and the story plays meanwhile', async () => {
    world.ai.broken.add('judge')
    await world.settle()
    expect(theatreCalls()).toEqual(['judge'])
    expect(await show()).toEqual({ status: 'waiting', scenes: [] })
    await stillPlays()

    world.ai.broken.clear()
    await world.tick()
    expect((await show()).status).toBe('preview')
    expect(world.problems.map(String).join()).not.toContain('பல்')
  })

  it('gives up on a judge that never answers, and never guesses', async () => {
    world.ai.broken.add('judge')
    await world.settle()
    await catchUp(5)

    expect(theatreCalls()).toEqual(['judge', 'judge', 'judge'])
    expect(await show()).toEqual(NOTHING)
    await stillPlays()
  })

  describe('when the day has little money left', () => {
    it('does not judge what it cannot pay for', async () => {
      await tell({ dailyLimitPaise: 500 })
      Object.assign(world.ai.prices, { judgeStory: 400 })
      await world.settle()
      await catchUp(4)

      expect(theatreCalls()).toEqual([])
      expect(await show()).toEqual({ status: 'waiting', scenes: [] })
      expect(await spent()).toBe(UNDERSTANDING)
      await stillPlays()
    })

    it('keeps the judgement for the day the scenes can be paid for', async () => {
      await tell({ dailyLimitPaise: 500 })
      // Suggestions cost the same reading, so this leaves room for one of them but not two.
      world.ai.prices.readStory = 250
      await world.settle()
      await catchUp(4)
      expect(theatreCalls()).toEqual(['judge'])

      for (const table of ['spending', 'spending_share']) await world.db.query(`delete from ${table}`)
      await world.tick()
      expect(theatreCalls()).toEqual(['judge', 'direct'])
      expect((await show()).status).toBe('preview')
    })
  })
})
