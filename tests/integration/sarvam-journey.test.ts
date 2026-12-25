import { beforeEach, describe, expect, it } from 'vitest'
import { judgePrice } from '../support/judge'
import { appaIn, appaTellsAStory, arjunStartsACircle, must, QUESTION, storyIn, ask } from '../support/people'
import { chatAnswer, createStandInSarvam, finishedMessage, heard, LINK, SECRETS } from '../support/sarvam'
import type { StandInSarvam } from '../support/sarvam'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const { SARVAM_CALLBACK_TOKEN: TOKEN, SARVAM_CALLBACK_URL: CALLBACK } = SECRETS

/** All of Anvaya with the real Sarvam adapters. Only the network is made up. */
describe('a story, understood by Sarvam', () => {
  let world: World
  let sarvam: StandInSarvam

  beforeEach(async () => {
    sarvam = createStandInSarvam()
    world = await createWorld({ outside: sarvam })
  })

  const spent = async () => {
    const { rows } = await world.db.query<{ paise: number }>('select paise from spending')
    return rows[0]?.paise ?? 0
  }
  const suggesting = (words: unknown[]) => {
    const content = JSON.stringify({ words, nextQuestion: 'What did Paati say?' })
    sarvam.answers.set('suggest', () => Response.json(chatAnswer(content)))
  }

  it('reaches Arjun whole, and costs only what was used', async () => {
    const asked = await appaTellsAStory(world)
    await world.settle()

    expect((await storyIn(asked)).understanding).toMatchObject({
      status: 'ready',
      transcript: { language: 'ta-IN', words: { length: 6 } },
      translation: [
        { fromWord: 0, toWord: 3, text: 'In English: உன் பல் காணாமல் போச்சு.' },
        { fromWord: 4, toWord: 5, text: 'In English: பாட்டி சிரிச்சா.' },
      ],
      wordsWorthKeeping: [{ word: 1, meaning: 'tooth', spelling: 'pal' }],
      nextQuestion: 'What did Paati say?',
    })
    expect(world.problems).toEqual([])
    expect(must(await asked.arjun('seeShow', { turnId: (await storyIn(asked)).id }))).toMatchObject({
      status: 'preview',
      scenes: { length: 2 },
    })
    // One minute of listening, two lines, one word, one judgement, and two readings: for suggestions and for scenes.
    const { transcribePerMinute, translatePerLine, readStory } = sarvam.ai.prices
    expect(await spent()).toBe(transcribePerMinute + 2 * translatePerLine + 1 + judgePrice(sarvam.ai) + 2 * readStory)
  })

  it('reads the question to Appa in his language', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    must(await arjun('setConsent', { kind: 'ai_processing', granted: true }))
    const { linkUrl } = must(
      await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }),
    )
    await world.settle()

    const seen = must(await world.browser(linkUrl)('seeQuestion', {}))
    expect(seen.question).toBe(`In English: ${QUESTION.text}`)
    expect(seen.readAloudUrl).toContain('https://')
    expect(sarvam.sent.at(-1)?.body).toMatchObject({ text: seen.question, language_code: 'ta-IN' })
  })

  const quoting = (status: number) =>
    new Response(`பல் ${SECRETS.SARVAM_API_KEY} ${TOKEN} ${LINK} <not json>`, { status })
  it.each([
    ['is broken', 'create', 500],
    ['is asked too fast', 'translate', 429],
    ['refuses the upload', 'upload', 403],
    ['lets a link expire', 'download', 403],
    ['garbles the transcript', 'download', 200],
    ['garbles the suggestions', 'suggest', 200],
  ] as const)('plays on, and reports nothing private, when Sarvam %s', async (_what, step, status) => {
    sarvam.answers.set(step, () => quoting(status))
    const asked = await appaTellsAStory(world)
    await world.settle()
    for (let i = 0; i < 4; i += 1) await world.tick()

    const story = await storyIn(asked)
    expect(story.understanding?.status).toBe('failed')
    must(await asked.arjun('play', { turnId: story.id }))
    expect(sarvam.steps().filter((one) => one === step).length).toBeLessThanOrEqual(3)
    expect(world.problems.length).toBeGreaterThan(0)
    const reports = world.problems.map((problem) => (problem instanceof Error ? inside(problem) : String(problem)))
    for (const secret of ['பல்', SECRETS.SARVAM_API_KEY, TOKEN, LINK]) expect(reports.join()).not.toContain(secret)
  })

  it('still shows the story when a spelling comes back empty', async () => {
    sarvam.answers.set('spell', () => Response.json({ request_id: 'only-this' }))
    const asked = await appaTellsAStory(world)
    await world.settle()

    expect(await asked.arjun('seeThread', { threadId: asked.thread.id })).toMatchObject({ ok: true })
  })

  it('keeps only suggestions that make sense', async () => {
    const tooth = { word: 1, meaning: 'tooth' }
    const nonsense = [-1, 1.5, '1', null, 999].map((word) => ({ word, meaning: 'nonsense' }))
    suggesting([...nonsense, null, 'பல்', { word: 4 }, { word: 4, meaning: ' ' }, { word: 4, meaning: 7 }, tooth])
    const asked = await appaTellsAStory(world)
    await world.settle()

    expect((await storyIn(asked)).understanding?.wordsWorthKeeping).toEqual([{ ...tooth, spelling: 'pal' }])
  })

  it('offers a word once, even if it is suggested twice', async () => {
    suggesting([
      { word: 1, meaning: 'tooth' },
      { word: 1, meaning: 'a tooth' },
    ])
    const asked = await appaTellsAStory(world)
    await world.settle()

    expect((await storyIn(asked)).understanding?.wordsWorthKeeping).toHaveLength(1)
  })

  it('never pays to spell more than the five words it asked for', async () => {
    const text = Array.from({ length: 60 }, (_, i) => `சொல்${String(i)}`).join(' ')
    sarvam.answers.set('download', () => Response.json(heard(text)))
    suggesting(Array.from({ length: 60 }, (_, word) => ({ word, meaning: 'a word' })))
    await appaTellsAStory(world)
    await world.settle()

    expect(sarvam.steps().filter((step) => step === 'spell').length).toBeLessThanOrEqual(5)
  })

  it('takes nothing from the day for a file that was never sent to Sarvam', async () => {
    // Our own door should have refused it, so this is only in case it ever slips through.
    world.files.read = () => Promise.resolve(new Blob(['<html>oops</html>']).stream())
    await appaTellsAStory(world).catch(() => null)
    await world.settle()
    for (let i = 0; i < 4; i += 1) await world.tick()

    expect(sarvam.sent).toEqual([])
    expect(await spent()).toBe(0)
  })

  it('sends Sarvam nothing when the day has no room for a recording', async () => {
    world = await createWorld({ outside: sarvam, dailyLimitPaise: 489 })
    const asked = await appaTellsAStory(world)
    await world.settle()
    expect((await storyIn(asked)).understanding?.status).toBe('daily_limit')
    expect(sarvam.sent).toEqual([])
  })

  it('believes only a finished message with the right token and a job it knows', async () => {
    const asked = await appaTellsAStory(world)
    const real = await takeCallback()
    const known = '{"job_id":"job-1"}'
    for (const token of [null, '', TOKEN.slice(0, -1), `${TOKEN}x`, TOKEN.toUpperCase()]) {
      expect(await world.receive(finishedMessage(CALLBACK, token, known))).toBe(401)
    }
    for (const body of ['', 'null', '[]', '"job-1"', '{}', '{"job_id":1}', '{"job_id":["job-1"]}', '{"job_id":"x"}']) {
      expect(await world.receive(finishedMessage(CALLBACK, TOKEN, body))).toBeLessThan(500)
    }
    await world.settle()
    expect(sarvam.steps()).not.toContain('status')
    expect((await storyIn(asked)).understanding?.status).toBe('waiting')

    expect(await world.receive(real)).toBe(200)
    await world.settle()
    expect((await storyIn(asked)).understanding?.status).toBe('ready')
    expect(world.problems).toEqual([])
  })

  /** Holds back the real message, so others can come first. */
  async function takeCallback(): Promise<Request> {
    for (let tries = 0; tries < 200; tries += 1) {
      const callback = sarvam.nextCallback()
      if (callback) return callback
      await new Promise((resolve) => setTimeout(resolve, 5))
    }
    throw new Error('Sarvam was never asked')
  }
})

/** Everything an error reporter would send. */
function inside(error: Error): string {
  return [error.name, error.message, error.stack, JSON.stringify(error), String(error.cause)].join(' ')
}
