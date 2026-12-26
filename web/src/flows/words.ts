import type { Language } from '@anvaya/shared'
import { tagOf } from './languages'
import type { ByPeople, Copy, Forms, Langs, Message, Value, Words } from './say'

/** One sentence. `to` is null until there is a translation, which counts only while `en` is what the design says. */
export interface Translated {
  en: string | Forms
  to: string | Forms | null
  /** A machine wrote it, and nobody has read it. Once `checked` has a day, it is English until somebody has. */
  unread?: true
}
export interface Part {
  /** The day a fluent reader checked all of it. It stays when a machine adds a sentence, which is then `unread`. */
  checked: string | null
  /** By their place in the copy, such as `join.title`. */
  sentences: Record<string, Translated>
  /** Which kind of AI did what, and on which day. */
  by?: { what: 'translated' | 'read'; by: string; on: string }[]
}
/** One language of a design, in `src/copy/languages/`. */
export interface LanguageFile {
  language: Language
  byAi: Part
  /** What no machine translates. Shown only once it is checked. */
  byPeople: Part
}

export interface Sentence {
  path: string
  text: string | Forms
  /** Whether it has something to fill in. */
  isCall: boolean
  isForPeople: boolean
}

const ENGLISH = 'en-IN'
const PLACE = /\{(\w+)\}/gu

const isCall = (copy: object): copy is Message => '$say' in copy
const isByPeople = (copy: object): copy is ByPeople => '$byPeople' in copy

/** The same shape, with something else in the place of each sentence. */
function mapped(copy: Copy, change: (sentence: Sentence) => unknown, path = '', isForPeople = false): unknown {
  if (typeof copy === 'function') throw new Error(`${path} is a function. Write it with say().`)
  if (typeof copy === 'string') return change({ path, text: copy, isCall: false, isForPeople })
  if (isCall(copy)) return change({ path, text: copy.$say, isCall: true, isForPeople })
  if (isByPeople(copy)) return mapped(copy.$byPeople, change, path, true)
  const inside = (one: Copy, key: string) => mapped(one, change, path === '' ? key : `${path}.${key}`, isForPeople)
  if (Array.isArray(copy)) return copy.map((one: Copy, at) => inside(one, String(at)))
  return Object.fromEntries(Object.entries(copy).map(([key, one]) => [key, inside(one, key)]))
}

export function sentencesOf(copy: Copy): Sentence[] {
  const all: Sentence[] = []
  mapped(copy, (sentence) => all.push(sentence))
  return all
}

/** The words of a design in one language, with English for each sentence that has none. */
export const wordsFrom = <En extends Copy>(en: En, from: LanguageFile | 'stretched' | null) =>
  spoken(en, from) as { words: Words<En>; langs: Langs<En> }

/** Without its types, because TypeScript gives up on those of a design it doesn't know yet. */
export function spoken(en: Copy, from: LanguageFile | 'stretched' | null): { words: unknown; langs: unknown } {
  const page = from === null || from === 'stretched' ? ENGLISH : tagOf(from.language)
  const found = (sentence: Sentence) => {
    if (from === 'stretched') return { text: stretched(sentence.text), tag: ENGLISH }
    const translated = from && translationOf(sentence, from)
    return translated ? { text: translated, tag: page } : { text: sentence.text, tag: ENGLISH }
  }
  return {
    words: mapped(en, (sentence) => {
      const { text, tag } = found(sentence)
      return sentence.isCall ? (values: Record<string, Value>) => fill(text, values, tag) : text
    }),
    langs: mapped(en, (sentence) => {
      const { tag } = found(sentence)
      return tag === page ? undefined : tag
    }),
  }
}

function translationOf({ path, text, isForPeople }: Sentence, { byAi, byPeople }: LanguageFile): string | Forms | null {
  if (isForPeople && byPeople.checked === null) return null
  const { checked, sentences } = isForPeople ? byPeople : byAi
  const found = sentences[path]
  if (!found || (checked !== null && found.unread)) return null
  return isSame(found.en, text) ? found.to : null
}

/** Whether people translated and checked everything that no machine may, as it is now. */
export const isComplete = (en: Copy, file: LanguageFile) =>
  sentencesOf(en).every((one) => !one.isForPeople || translationOf(one, file) !== null)

export function isSame(one: string | Forms, other: string | Forms): boolean {
  if (typeof one === 'string' || typeof other === 'string') return one === other
  const forms = Object.entries(one)
  return (
    forms.length === Object.keys(other).length &&
    forms.every(([form, text]) => new Map(entries(other)).get(form) === text)
  )
}
const entries = (forms: Forms): [string, string][] => Object.entries(forms)

function fill(text: string | Forms, values: Record<string, Value>, tag: string): string {
  const sentence = typeof text === 'string' ? text : formFor(text, values.count, tag)
  // In one go, so that nothing in a name is ever taken for a place to fill in.
  return sentence.replaceAll(PLACE, (_place, name: string) => shown(values[name] ?? '', tag))
}

function formFor(forms: Forms, count: Value | undefined, tag: string): string {
  if (typeof count !== 'number') return forms.other
  const form = forms[new Intl.PluralRules(tag).select(count)] ?? forms.other
  // Some languages count 0 as one, and "Only you" would be wrong for nobody.
  return count === 1 || form.includes('{count}') ? form : forms.other
}

function shown(value: Value, tag: string): string {
  if (typeof value === 'function') return value(tag)
  if (typeof value === 'number') return new Intl.NumberFormat(tag).format(value)
  return typeof value === 'string' ? value : new Intl.ListFormat(tag).format(value)
}

/** Each word 40% longer, to find what doesn't fit. What is filled in stays. */
function stretched(text: string | Forms): string | Forms {
  if (typeof text === 'string') return text.replaceAll(/\{\w+\}|[^\s{}]+/gu, longer)
  return Object.fromEntries(Object.entries(text).map(([form, one]) => [form, stretched(one)])) as Forms
}
const longer = (word: string) =>
  word.startsWith('{') ? word : word.replace(/\p{L}/u, (first) => first + 'o'.repeat(Math.ceil(word.length * 0.4)))
