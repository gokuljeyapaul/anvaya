import type { Language } from '@anvaya/shared'
import type { Mistake, Verdict } from '../../api/src/integrations/app-words-port'
import { createAppWords } from '../../api/src/integrations/sarvam'
import { wrongWithSentence } from '../../scripts/app-words/check'
import { isYes, rupees, within } from '../../scripts/app-words/pay'
import type { Payer } from '../../scripts/app-words/pay'
import { asked, batchesOf, missingFrom } from '../../scripts/app-words/plan'
import type { Copy } from '../../web/src/flows/say'
import { sentencesOf } from '../../web/src/flows/words'
import { likely } from '../support/group-report'
import { rangeOf } from '../support/score'

export interface Item {
  /** Its place, and its form where there are some, such as `people#one`. */
  key: string
  english: string
  place: string
  count?: string
  /** What the part it is in is for. */
  about: Record<string, string>
}
export interface Judged {
  key: string
  a: Mistake[]
  b: Mistake[]
  better: 'a' | 'b' | 'same'
}
export interface ExamQuestion {
  english: string
  place: string
  kind: Mistake
  right: string
  wrong: string
}
type Answers = Record<string, string>

export interface CompareNeeds extends Payer {
  language: Language
  items: Item[]
  exam: ExamQuestion[]
  a: Answers
  b: Answers
  /** Draws the order and the sample, the same ones each time. */
  seed: number
  sample?: number
  /** What was judged before. It is never paid for again. */
  before?: Judged[]
  send: typeof fetch
  keep: (judged: Judged[]) => void
  mostPaise?: number
}

const AT_ONCE = 20
const MOST_PAISE = 5000
/** Of 12, one may be wrong. */
const PASSES = 11 / 12

/** Every sentence that a machine may translate, once, and each form of a number by itself. */
export function itemsOf(en: Copy, notes: Record<string, string>, language: Language): Item[] {
  const nothing = { checked: null, sentences: {} }
  const wanted = missingFrom(sentencesOf(en), { language, byAi: nothing, byPeople: nothing })
  return wanted.flatMap((one) => {
    const { about, sentences } = asked([one], notes, language)
    return sentences.map(({ english, place, count }) => ({
      ...{ key: count ? `${place}#${count}` : place, english, place, about },
      ...(count && { count }),
    }))
  })
}

interface Pair {
  item: Item
  a: string
  b: string
  isAFirst: boolean
}

/** Has a judge compare them without names. It costs money, so it needs a typed yes. */
export async function compareApp(needs: CompareNeeds): Promise<number> {
  const { language, say, before = [] } = needs
  const random = drawsFrom(needs.seed)
  const both = needs.items.filter(({ key }) => needs.a[key] !== undefined && needs.b[key] !== undefined)
  sayChecks(needs, both)
  const drawn = shuffled(both, random).slice(0, needs.sample ?? both.length)
  const toPair = (item: Item): Pair => ({
    item,
    a: needs.a[item.key] ?? '',
    b: needs.b[item.key] ?? '',
    isAFirst: random() < 0.5,
  })
  const pairs = drawn.map(toPair).filter(({ item }) => !before.some(({ key }) => key === item.key))
  const questions = needs.exam.map(({ english, place, right, wrong }, at): Pair => {
    return {
      item: { key: `exam${String(at)}`, english, place, about: {} },
      a: right,
      b: wrong,
      isAFirst: random() < 0.5,
    }
  })

  const sarvam = createAppWords({ apiKey: needs.settings.SARVAM_API_KEY ?? '', send: needs.send })
  const all = [questions, ...batchesOf(pairs, AT_ONCE)].map((batch) => {
    const words = wordsOf(batch, language)
    return { batch, words, price: sarvam.mostPaise.compare(words) }
  })
  const { now, most } = within(all, needs.mostPaise ?? MOST_PAISE)
  const count = String(now.flatMap(({ batch }) => batch).length - questions.length)
  say(`${count} pairs and the exam: ${String(now.length)} requests, at most ${rupees(most)}.`)
  if (!(await isYes(needs, `judges ${count} pairs`, most))) return 1

  const judged = [...before]
  let paid = 0
  for (const { batch, words, price } of now) {
    const { verdicts, paise } = await sarvam.compare(words)
    paid += paise ?? price
    const found = batch.flatMap(({ item, isAFirst }, at) => {
      const verdict = verdicts.get(String(at))
      return verdict ? [{ key: item.key, ...named(verdict, isAFirst) }] : []
    })
    if (batch === questions) {
      if (!hasPassed(found, questions.length, say)) return 1
      continue
    }
    judged.push(...found)
    needs.keep(judged)
  }
  say(`Paid about ${rupees(paid)}.`)
  sayResult(needs, judged)
  return 0
}

function wordsOf(batch: Pair[], to: Language) {
  return {
    to,
    about: Object.assign({}, ...batch.map(({ item }) => item.about)) as Record<string, string>,
    sentences: batch.map(({ item: { english, place, count }, a, b, isAFirst }, at) => ({
      ...{ id: String(at), english, place, ...(count && { count }) },
      ...(isAFirst ? { one: a, two: b } : { one: b, two: a }),
    })),
  }
}

function named({ one, two, better }: Verdict, isAFirst: boolean): Omit<Judged, 'key'> {
  const [a, b] = isAFirst ? [one, two] : [two, one]
  if (better === 'same') return { a, b, better }
  return { a, b, better: (better === 'one') === isAFirst ? 'a' : 'b' }
}

function hasPassed(found: Judged[], of: number, say: Payer['say']): boolean {
  const right = found.filter(({ better }) => better === 'a').length
  say(`The judge's exam: ${String(right)} of ${String(of)}.`)
  if (right >= of * PASSES) return true
  say('It failed, so its verdict would not count. Nothing more is asked.')
  return false
}

const wrongIn = (answers: Answers, items: Item[], language: Language) =>
  items.filter(({ key, english, count }) =>
    wrongWithSentence(english, answers[key] ?? '', language, count === 'one' ? ['{count}'] : []),
  )

/** By our own check, for all of them, whatever is judged. */
function sayChecks({ a, b, language, say, items }: CompareNeeds, both: Item[]): void {
  if (both.length < items.length) say(`${String(items.length - both.length)} have no answer from one of the two.`)
  for (const [name, answers] of Object.entries({ A: a, B: b }))
    say(`${name}: our check refuses ${String(wrongIn(answers, both, language).length)} of ${String(both.length)}.`)
}

function sayResult({ a, b, language, say, items }: CompareNeeds, judged: Judged[]): void {
  for (const [name, answers, side] of [['A', a, 'a'] as const, ['B', b, 'b'] as const]) {
    const refused = new Set(wrongIn(answers, items, language).map(({ key }) => key))
    const good = judged.filter((one) => one[side].length === 0 && !refused.has(one.key)).length
    const range = likely(rangeOf(good / judged.length, judged.length))
    say(`${name}: ${String(good)} of ${String(judged.length)} can be used as they are, likely ${range}.`)
    say(`${name}: ${kindsIn(judged.flatMap((one) => one[side]))}`)
  }
  const { a: forA, b: forB, same, chance, verdict } = resultOf(judged)
  say(
    `A better: ${String(forA)}, B better: ${String(forB)}, the same: ${String(same)}. By chance: ${chance.toFixed(3)}.`,
  )
  say(`So: ${verdict}.`)
}

function kindsIn(all: Mistake[]): string {
  const counted = new Map<Mistake, number>()
  for (const one of all) counted.set(one, (counted.get(one) ?? 0) + 1)
  return [...counted].map(([kind, n]) => `${kind} ${String(n)}`).join(', ') || 'no mistakes'
}

/** Whether the difference is more than chance makes, by the sign test. */
export function resultOf(judged: Judged[]) {
  const of = (which: Judged['better']) => judged.filter(({ better }) => better === which).length
  const [a, b, same] = [of('a'), of('b'), of('same')]
  const chance = chanceOf(Math.min(a, b), a + b)
  const verdict = chance >= 0.05 ? 'no clear difference' : a > b ? 'A is better' : 'B is better'
  return { a, b, same, chance, verdict }
}

/** How often a coin would fall at least so unevenly. */
function chanceOf(fewer: number, all: number): number {
  let [one, sum] = [0.5 ** all, 0]
  for (let n = 0; n <= fewer; n += 1) {
    sum += one
    one = (one * (all - n)) / (n + 1)
  }
  return Math.min(1, 2 * sum)
}

/** The same numbers from 0 to 1 for the same seed (mulberry32). */
function drawsFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const shuffled = <T>(all: T[], random: () => number): T[] =>
  all
    .map((one) => ({ one, at: random() }))
    .toSorted((one, other) => one.at - other.at)
    .map(({ one }) => one)
