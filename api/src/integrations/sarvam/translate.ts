import { UnusableAnswer } from '../chat'
import { AiFailed } from '../ports'
import type { TranslationPort } from '../ports'
import type { CallSarvam } from './client'

/** Sarvam Translate takes this many characters at once. */
const MOST = 2000
/** A full stop in any of our languages, with any closing quote, or a new line. */
const SENTENCE_END = /[.!?…।॥۔؟᱾᱿꯫]["'”’)\]]*(?=\s)|\n/gu

export function createTranslation(call: CallSarvam): TranslationPort {
  return {
    async translate({ text, from, to }) {
      if (from === to || text.trim() === '') return text
      const translated: string[] = []
      for (const part of partsOf(text)) {
        const words = part.trim()
        // One at a time, so nothing more is paid for once one fails.
        const answer = words === '' ? '' : await ask(words).catch(unlessFirst(translated.length > 0))
        // The spaces and new lines around it are ours to keep, and not worth paying for.
        const start = part.length - part.trimStart().length
        translated.push(part.slice(0, start) + answer + part.slice(start + words.length))
      }
      return translated.join('')

      async function ask(input: string): Promise<string> {
        const body = { input, source_language_code: from, target_language_code: to, model: 'sarvam-translate:v1' }
        const { translated_text: answer } = ((await call('/translate', body)) ?? {}) as { translated_text?: unknown }
        if (typeof answer !== 'string' || answer.trim() === '') throw new UnusableAnswer()
        return answer.trim()
      }
    },
  }
}

/** A refused part is free, but the parts before it were not. */
const unlessFirst = (somePaid: boolean) => (error: unknown) => {
  if (!somePaid || !(error instanceof AiFailed)) throw error
  throw new AiFailed(error.name, { ...error.failure, charged: true })
}

/** Together they are the whole text again. */
function partsOf(text: string): string[] {
  const parts = []
  let rest = text
  while (rest.length > MOST) {
    const end = endOfPart(rest)
    parts.push(rest.slice(0, end))
    rest = rest.slice(end)
  }
  return [...parts, rest]
}

/** After the last sentence that fits, or else before the last word that doesn't. Only a giant word is ever cut. */
function endOfPart(text: string): number {
  const reach = text.slice(0, MOST + 1)
  const sentence = [...reach.matchAll(SENTENCE_END)]
    .map((end) => end.index + end[0].length)
    .findLast((end) => end <= MOST)
  if (sentence !== undefined) return sentence
  for (let at = MOST; at > 0; at -= 1) if (/\s/u.test(reach.charAt(at))) return at
  // Never between the two halves of one character.
  return /[\ud800-\udbff]/u.test(reach.charAt(MOST - 1)) ? MOST - 1 : MOST
}
