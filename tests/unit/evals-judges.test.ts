import { describe, expect, it } from 'vitest'
import { checkCaptions } from '../../evals/jobs/captions'
import { checkWords } from '../../evals/jobs/suggestions'
import { marksOf, mayJudgeAfter } from '../../evals/judges/exam'
import type { Graded } from '../../evals/judges/exam'
import { EXAM } from '../../evals/judges/exam-cases'
import { askJudge, JUDGES } from '../../evals/judges/one-judge'
import { PAIRS } from '../../evals/judges/pairs'
import { createPanel } from '../../evals/judges/panel'
import type { AskOne } from '../../evals/judges/panel'
import { TOPICS } from '../../evals/judges/questions'
import { TOOTH } from '../../evals/stories/gentle'

const [FIRST, SECOND] = JUDGES
const material = { word: 'x' }

/** A judge that always says the same. */
const saying =
  (answers: Partial<Record<string, boolean>>): AskOne =>
  (judge, _material, questions) =>
    Promise.resolve(questions.map(() => ({ judge, yes: answers[judge] ?? false, why: 'because', words: '' })))
const everybody = () => true

describe('two judges', () => {
  it('count only when they agree', async () => {
    const agreed = createPanel(saying({ [FIRST]: true, [SECOND]: true }), everybody)
    expect(await agreed('meaning', material)).toMatchObject([{ yes: true }])
    const split = createPanel(saying({ [FIRST]: true, [SECOND]: false }), everybody)
    const [verdict] = await split('meaning', material)
    expect(verdict).toMatchObject({ yes: null, dispute: { opinions: [{ yes: true }, { yes: false }] } })
  })

  it('leave it to the one that passed its exam, and to people when none did', async () => {
    const ask = saying({ [FIRST]: true, [SECOND]: false })
    expect(await createPanel(ask, (judge) => judge === FIRST)('meaning', material)).toMatchObject([{ yes: true }])
    expect(await createPanel(ask, () => false)('meaning', material)).toMatchObject([{ yes: null }])
  })

  it('leave it to people when one gives no usable answer', async () => {
    const ask: AskOne = async (judge, ...rest) => (judge === SECOND ? null : saying({ [FIRST]: true })(judge, ...rest))
    expect(await createPanel(ask, everybody)('meaning', material)).toMatchObject([{ yes: null }])
  })

  it('leave a disputed answer out of the score, neither right nor wrong', async () => {
    const split = createPanel(saying({ [FIRST]: true, [SECOND]: false }), everybody)
    const checks = await checkCaptions(TOOTH, TOOTH.english, split)
    expect(checks.filter(({ dispute }) => dispute)).toHaveLength(2)
    expect(checks.filter(({ dispute }) => !dispute).every(({ score }) => score === 1)).toBe(true)

    const unlisted = { words: [{ word: 14, meaning: 'tooth' }], nextQuestion: '' }
    const words = await checkWords(TOOTH, unlisted, split)
    expect(words.filter(({ dispute }) => dispute)).toHaveLength(1)
    expect(words.map(({ what }) => what).join()).not.toContain('Every meaning')
  })
})

describe('one judge', () => {
  const answering = (content: unknown) => () =>
    Promise.resolve(
      Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] }),
    )

  it('points at the words and gives its reason before its verdict', async () => {
    let sent = ''
    const send: typeof fetch = async (_url, init) => {
      sent = typeof init?.body === 'string' ? init.body : ''
      return answering({ answers: [{ words: 'a', why: 'b', answer: 'yes' }] })()
    }
    expect(await askJudge(send, FIRST, material, TOPICS.meaning)).toEqual([
      { judge: FIRST, yes: true, why: 'b', words: 'a' },
    ])
    expect(sent).toMatch(/words.+why.+answer/su)
  })

  it.each([
    ['something other than yes or no', { answers: [{ words: '', why: '', answer: 'maybe' }] }],
    ['no reason', { answers: [{ words: '', answer: 'yes' }] }],
    ['too few answers', { answers: [] }],
  ])('is never taken for a verdict when it says %s', async (_what, content) => {
    expect(await askJudge(answering(content), FIRST, material, TOPICS.meaning)).toBeNull()
  })
})

describe('the exam', () => {
  const graded = (wrong: string | null, accepted: boolean): Graded => {
    const [one] = EXAM.filter(({ topic }) => topic === 'meaning')
    if (!one) throw new Error('There is no exam')
    return { one: { ...one, wrong }, judge: FIRST, accepted, why: '' }
  }
  const many = (count: number, one: Graded) => Array<Graded>(count).fill(one)
  const [letBy, caught, blamed, fine] = [
    graded('it is wrong', true),
    graded('it is wrong', false),
    graded(null, false),
    graded(null, true),
  ]

  it('counts what a judge lets by apart from what it blames', () => {
    expect(marksOf([...many(3, caught), letBy, ...many(4, fine)])).toEqual({
      agrees: 0.875,
      missed: 0.25,
      blamed: 0,
      of: 8,
    })
  })

  it.each([
    ['one in ten let by', [...many(9, caught), letBy, ...many(10, fine)], true],
    ['two in ten let by', [...many(8, caught), ...many(2, letBy), ...many(10, fine)], false],
    ['two in ten blamed', [...many(10, caught), ...many(8, fine), ...many(2, blamed)], false],
  ])('with %s', (_what, all, passes) => {
    const mayJudge = mayJudgeAfter({ graded: all, compared: [], missing: [] })
    expect(mayJudge(FIRST, 'meaning')).toBe(passes)
    expect(mayJudge(FIRST, 'captions'), 'about what it was never asked').toBe(false)
    expect(mayJudgeAfter({ graded: all, compared: [], missing: [FIRST] })(FIRST, 'meaning')).toBe(false)
  })

  it('is half wrong in every language and topic, and a wrong answer really differs from the right one', () => {
    const wrong = EXAM.filter((one) => one.wrong !== null)
    expect(wrong).toHaveLength(EXAM.length / 2)
    for (const language of new Set(EXAM.map((one) => one.language)))
      for (const topic of Object.keys(TOPICS)) {
        const some = EXAM.filter((one) => one.language === language && one.topic === topic)
        expect(some.filter((one) => one.wrong === null)).toHaveLength(some.length / 2)
        expect(new Set(some.map(({ material: one }) => JSON.stringify(one))).size).toBe(some.length)
      }
  })

  it('compares as many long wrong tellings as short ones', () => {
    expect(PAIRS.filter(({ right, wrong }) => wrong.length > right.length)).toHaveLength(PAIRS.length / 2)
  })
})
