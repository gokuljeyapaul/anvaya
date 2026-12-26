import { describe, expect, it } from 'vitest'
import { compareApp, itemsOf, resultOf } from '../../evals/app-words/compare'
import type { CompareNeeds, Judged } from '../../evals/app-words/compare'
import { byPeople, say } from '../../web/src/flows/say'
import { standIn } from '../support/app-words-stand-in'

const EN = {
  ...Object.fromEntries(Array.from({ length: 30 }, (_, n) => [`s${String(n)}`, `Send it ${String(n)} times`])),
  people: say({ one: 'Only you', other: '{count} people' }),
  secret: byPeople('Only for people'),
}
const items = itemsOf(EN, { s1: 'A button.' }, 'ta-IN')
const good = Object.fromEntries(
  items.map(({ key, english }) => [key, `நல்ல ${english.replaceAll(/[a-z]+(?!\w*\})/giu, '')}`]),
)
const bad = Object.fromEntries(items.map(({ key }) => [key, 'கெட்ட']))
const exam = [
  { english: 'Try again', place: 'a button', kind: 'grammar' as const, right: 'நல்ல அ', wrong: 'கெட்ட அ' },
  { english: 'Listen', place: 'a button', kind: 'literary' as const, right: 'நல்ல ஆ', wrong: 'கெட்ட ஆ' },
]
/** Always knows which is the good one. */
const judge = () =>
  standIn(({ one = '' }) => {
    const isFirst = one.startsWith('நல்ல')
    return { one: isFirst ? [] : ['meaning'], two: isFirst ? ['meaning'] : [], better: isFirst ? 'one' : 'two' }
  })
const run = async (send: typeof fetch, more: Partial<CompareNeeds> = {}) => {
  const said: string[] = []
  const kept: Judged[][] = []
  const done = await compareApp({
    ...{ language: 'ta-IN', items, exam, a: good, b: bad, seed: 7, send },
    settings: { SARVAM_API_KEY: 'made-up' },
    say: (line) => said.push(line),
    ask: () => Promise.resolve('yes'),
    keep: (judged) => kept.push(judged),
    ...more,
  })
  return { done, kept, text: said.join('\n') }
}

describe('comparing two translators', () => {
  it('takes every sentence a machine may translate, with each form by itself', () => {
    expect(items).toHaveLength(32)
    expect(items.filter(({ key }) => key.startsWith('people')).map(({ key }) => key)).toEqual([
      'people#one',
      'people#other',
    ])
  })

  it('shows them without names, in a drawn order', async () => {
    const { sent, send } = judge()
    const { text } = await run(send)
    const asked = sent.flatMap(({ sentences }) => sentences)
    const first = asked.filter(({ one }) => one?.startsWith('நல்ல')).length
    expect(asked).toHaveLength(34)
    expect(first).toBeGreaterThan(5)
    expect(first).toBeLessThan(29)
    expect(JSON.stringify(sent)).not.toMatch(/IndicTrans|gemma/iu)
    expect(text).toMatch(/exam: 2 of 2/iu)
    expect(text).toMatch(/A is better/u)
  })

  it('takes the same drawn ones each time for a sample', async () => {
    const [one, other] = [judge(), judge()]
    await run(one.send, { sample: 10 })
    await run(other.send, { sample: 10 })
    expect(one.sent.flatMap(({ sentences }) => sentences)).toHaveLength(12)
    expect(one.sent).toEqual(other.sent)
  })

  it.each<[string, Partial<CompareNeeds>]>([
    ['without a yes', { ask: () => Promise.resolve('y') }],
    ['where nobody sits', { ask: null }],
    ['in CI', { settings: { SARVAM_API_KEY: 'made-up', CI: 'true' } }],
  ])('pays nothing %s, but says the price', async (_when, more) => {
    const { sent, send } = judge()
    const { done, text } = await run(send, more)
    expect([done, sent]).toEqual([1, []])
    expect(text).toMatch(/32 pairs.*at most ₹\d/u)
  })

  it('counts nothing when the judge fails its exam, and stops there', async () => {
    const { sent, send } = standIn(() => ({ one: [], two: [], better: 'same' }))
    const { done, text } = await run(send)
    expect([done, sent.length]).toEqual([1, 1])
    expect(text).toMatch(/exam: 0 of 2/iu)
  })

  it('says there is no clear difference when chance could have made it', () => {
    const judged = (better: 'a' | 'b', n: number): Judged[] =>
      Array.from({ length: n }, (_, at) => ({ key: `${better}${String(at)}`, a: [], b: [], better }))
    expect(resultOf([...judged('a', 9), ...judged('b', 5)]).verdict).toBe('no clear difference')
    expect(resultOf([...judged('a', 30), ...judged('b', 8)]).verdict).toBe('A is better')
    expect(resultOf(judged('b', 6)).verdict).toBe('B is better')
    expect(resultOf(judged('b', 5)).verdict).toBe('no clear difference')
  })
})
