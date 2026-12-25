import { beforeEach, describe, expect, it } from 'vitest'
import { judgePrice } from '../support/judge'
import { appaTellsAStory, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { chatAnswer, createStandInSarvam, finishedMessage, heard, SECRETS } from '../support/sarvam'
import type { StandInSarvam } from '../support/sarvam'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const STORY = 'உன் பல் காணாமல் போச்சு. பாட்டி சிரிச்சா.'
const A_MINUTE = 49

describe('when Sarvam does not go to plan', () => {
  let world: World
  let sarvam: StandInSarvam

  const start = async (dailyLimitPaise = 7500) => {
    sarvam = createStandInSarvam()
    world = await createWorld({ outside: sarvam, dailyLimitPaise })
    world.files.read = () => Promise.resolve(new Blob(['OggS and sound']).stream())
  }
  beforeEach(() => start())

  /** Everything after listening: two lines, one word, one judgement, and two readings. */
  const understanding = () => 2 * 5 + 1 + judgePrice(sarvam.ai) + 2 * 40
  const spent = async () => {
    const { rows } = await world.db.query<{ paise: number }>('select paise from spending')
    return rows[0]?.paise ?? 0
  }
  const catchUp = async (times: number) => {
    for (let i = 0; i < times; i += 1) await world.tick()
  }
  const paidJobs = () => sarvam.steps().filter((step) => step === 'start').length
  const statusOf = async (asked: Asked) => (await storyIn(asked)).understanding?.status
  const stillPlays = async (asked: Asked) => {
    must(await asked.arjun('play', { turnId: (await storyIn(asked)).id }))
  }

  it.each([
    ['an empty list of words', { language_code: 'ta-IN', words: [] }],
    ['no words', { language_code: 'ta-IN', transcript: '' }],
  ])('pays once for a silent recording: %s', async (_what, silence) => {
    sarvam.answers.set('download', () => Response.json(silence))
    const asked = await appaTellsAStory(world)
    await world.settle()
    await catchUp(5)

    expect(paidJobs()).toBe(1)
    expect(await statusOf(asked)).toBe('failed')
    expect(await spent()).toBeLessThanOrEqual(10 * A_MINUTE)
    await stillPlays(asked)
  })

  describe('a finished transcript that cannot be fetched', () => {
    const lostConnection = () => Promise.reject(new TypeError('fetch failed'))
    const answering = (status: number) => () => new Response('', { status })
    const troubles = [
      ['the link expired', 'download', answering(403)],
      ['the storage is down', 'download', answering(503)],
      ['the connection drops', 'download', lostConnection],
      ['Sarvam is down', 'status', answering(500)],
    ] as const

    it.each(troubles)('is fetched again, not paid for again, when %s', async (_what, step, trouble) => {
      sarvam.answers.set(step, trouble)
      const asked = await appaTellsAStory(world)
      await world.settle()
      expect(await statusOf(asked)).toBe('waiting')

      sarvam.answers.delete(step)
      await world.tick()

      expect(await statusOf(asked)).toBe('ready')
      expect(paidJobs()).toBe(1)
      expect(await spent()).toBe(A_MINUTE + understanding())
    })

    it('is given up on in the end', async () => {
      sarvam.answers.set('download', answering(403))
      const asked = await appaTellsAStory(world)
      await world.settle()
      await catchUp(10)
      const tries = sarvam.sent.length
      await catchUp(3)

      expect(sarvam.sent).toHaveLength(tries)
      expect(await statusOf(asked)).toBe('failed')
      expect(paidJobs()).toBe(1)
      await stillPlays(asked)
    })
  })

  // Many catch-ups, so tries that did nothing can't quietly use up the attempts or the day's money.
  it.each(['create', 'start', 'translate', 'suggest', 'spell'] as const)(
    'waits for more credits, then carries on: %s',
    async (step) => {
      sarvam.answers.set(step, () => new Response('பல்', { status: 402 }))
      const asked = await appaTellsAStory(world)
      await world.settle()
      expect(await statusOf(asked)).toBe('daily_limit')
      await catchUp(16)
      expect(await statusOf(asked)).toBe('daily_limit')
      await stillPlays(asked)

      sarvam.answers.delete(step)
      await world.tick()

      expect(await statusOf(asked)).toBe('ready')
      expect(world.problems.map(String).join()).not.toContain('பல்')
    },
  )

  it('waits for more credits to judge a story, and offers its show afterwards', async () => {
    sarvam.answers.set('judge', () => new Response('பல்', { status: 402 }))
    const asked = await appaTellsAStory(world)
    await world.settle()
    await catchUp(16)
    const show = async () => must(await asked.arjun('seeShow', { turnId: (await storyIn(asked)).id })).status
    expect(await show()).toBe('waiting')
    expect(await statusOf(asked)).toBe('ready')
    expect(sarvam.steps()).not.toContain('direct')

    sarvam.answers.delete('judge')
    await world.tick()
    expect(await show()).toBe('preview')
    expect(await spent()).toBe(A_MINUTE + understanding())
  })

  it('hears a finished message that arrives before we have noted which job it is about', async () => {
    const { SARVAM_CALLBACK_URL: url, SARVAM_CALLBACK_TOKEN: token } = SECRETS
    sarvam.answers.set('start', async () => {
      await world.receive(finishedMessage(url, token, '{"job_id":"job-1","job_state":"Completed"}'))
      // Time to look for the job and not find it.
      await new Promise((resolve) => setTimeout(resolve, 100))
      return Response.json({})
    })
    const asked = await appaTellsAStory(world)
    await world.settle()
    await world.tick()

    expect(await statusOf(asked)).toBe('ready')
    expect(paidJobs()).toBe(1)
  })

  describe('a recording longer than was set aside', () => {
    const tellFor = (seconds: number) => {
      const { words, ...rest } = heard(STORY)
      const longer = words.map((word, i) => (i === words.length - 1 ? { ...word, end: seconds } : word))
      sarvam.answers.set('download', () => Response.json({ ...rest, words: longer }))
    }

    it('counts every minute', async () => {
      tellFor(12.5 * 60)
      await appaTellsAStory(world)
      await world.settle()
      expect(await spent()).toBe(13 * A_MINUTE + understanding())
    })

    it('counts them even past the limit, and then stops spending', async () => {
      await start(500)
      tellFor(12.5 * 60)
      const asked = await appaTellsAStory(world)
      await world.settle()

      expect(await spent()).toBe(13 * A_MINUTE)
      expect((await storyIn(asked)).understanding).toMatchObject({
        status: 'daily_limit',
        transcript: { words: { length: 6 } },
      })
      expect(sarvam.steps()).not.toContain('translate')
    })
  })

  it.each(['', ' \n'])('shows no question when the model has none, but keeps its words: %j', async (nextQuestion) => {
    const content = JSON.stringify({ words: [{ word: 1, meaning: 'tooth' }], nextQuestion })
    sarvam.answers.set('suggest', () => Response.json(chatAnswer(content)))
    const asked = await appaTellsAStory(world)
    await world.settle()

    expect((await storyIn(asked)).understanding).toMatchObject({
      status: 'ready',
      wordsWorthKeeping: [{ word: 1, meaning: 'tooth', spelling: 'pal' }],
      nextQuestion: null,
    })
  })

  it('never waits forever for an answer', async () => {
    await appaTellsAStory(world)
    await world.settle()

    expect(sarvam.steps()).toEqual(expect.arrayContaining(['upload', 'download']))
    expect(sarvam.sent.filter(({ limited }) => !limited).map(({ step }) => step)).toEqual([])
  })
})
