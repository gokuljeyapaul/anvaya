import { MISTAKES } from '../app-words-port'
import type { AppWords, AppWordsPort, Doubt, Mistake, Verdict } from '../app-words-port'
import { toCompare, toRead, toTranslate } from './app-words-instructions'
import { UnusableAnswer } from './story'

export interface AppWordsQuestion {
  system: string
  user: string
  /** The shape of the answer, as most chat services take it. */
  format: object
}
/** The chat service behind it. */
export interface AppWordsChat {
  mostPaise(question: AppWordsQuestion): number
  ask(question: AppWordsQuestion): Promise<{ answer: unknown; paise: number | null }>
}

const text = { type: 'string' }
const kind = { type: 'string', enum: MISTAKES }
const kinds = { type: 'array', items: kind }
const FORMATS = {
  translate: formatOf({ id: text, text }),
  read: formatOf({ id: text, kind, why: text, better: text }),
  compare: formatOf({ id: text, one: kinds, two: kinds, better: { type: 'string', enum: ['one', 'two', 'same'] } }),
}

function formatOf(properties: Record<string, object>) {
  const one = { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
  const schema = {
    type: 'object',
    properties: { sentences: { type: 'array', items: one } },
    required: ['sentences'],
    additionalProperties: false,
  }
  return { type: 'json_schema', json_schema: { name: 'sentences', strict: true, schema } }
}

/** A chat model, not a translation service: only it can be told what a sentence is for. */
export function createAppWordsBy(chat: AppWordsChat): AppWordsPort {
  const questionOf = ({ to, about, sentences }: AppWords, system: typeof toRead, format: object) => ({
    system: system(to),
    user: JSON.stringify({ about, sentences }),
    format,
  })
  const translate = (words: AppWords) => questionOf(words, toTranslate, FORMATS.translate)
  const read = (words: AppWords) => questionOf(words, toRead, FORMATS.read)
  const compare = (words: AppWords) => questionOf(words, toCompare, FORMATS.compare)
  return {
    mostPaise: {
      translate: (words) => chat.mostPaise(translate(words)),
      read: (words) => chat.mostPaise(read(words)),
      compare: (words) => chat.mostPaise(compare(words)),
    },
    async translate(words) {
      const { answer, paise } = await chat.ask(translate(words))
      return { texts: byId(answer, ({ text }) => (typeof text === 'string' ? text.trim() : null)), paise }
    },
    async read(words) {
      const { answer, paise } = await chat.ask(read(words))
      const doubts = byId(answer, doubtIn)
      // It sometimes proposes the very same sentence, and then there is nothing wrong.
      for (const { id, text } of words.sentences) if (doubts.get(id)?.better === text.trim()) doubts.delete(id)
      return { doubts, paise }
    },
    async compare(words) {
      const { answer, paise } = await chat.ask(compare(words))
      return { verdicts: byId(answer, verdictIn), paise }
    },
  }
}

type Said = Record<string, unknown>

function byId<T>(answer: unknown, find: (one: Said) => T | null): Map<string, T> {
  const { sentences } = (answer ?? {}) as { sentences?: unknown }
  if (!Array.isArray(sentences)) throw new UnusableAnswer()
  return new Map(
    sentences.flatMap((one: unknown) => {
      const said = (one ?? {}) as Said
      const found = find(said)
      return typeof said.id === 'string' && found !== null ? [[said.id, found] as const] : []
    }),
  )
}

const isMistake = (one: unknown): one is Mistake => MISTAKES.some((kind) => kind === one)

/** With another kind than ours it still counts, because leaving it out would say that all is well. */
function doubtIn({ kind, why, better }: Said): Doubt | null {
  if (typeof why !== 'string' || typeof better !== 'string') return null
  return { kind: isMistake(kind) ? kind : 'meaning', why: why.trim(), better: better.trim() }
}

function verdictIn({ one, two, better }: Said): Verdict | null {
  if (!Array.isArray(one) || !Array.isArray(two)) return null
  if (better !== 'one' && better !== 'two' && better !== 'same') return null
  return { one: one.filter(isMistake), two: two.filter(isMistake), better }
}
