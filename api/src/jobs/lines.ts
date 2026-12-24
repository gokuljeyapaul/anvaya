import type { Transcript } from '@anvaya/shared'

export interface Line {
  fromWord: number
  toWord: number
  text: string
}

const LONGEST_LINE = 12
/** Includes the danda, which ends a sentence in Hindi and several other languages. */
const SENTENCE_END = /[.?!।…]$/u

/** Splits a transcript into caption lines: one sentence each, or less when a sentence runs on. */
export function linesOf(words: Transcript['words']): Line[] {
  const lines: Line[] = []
  let fromWord = 0
  words.forEach(({ text }, toWord) => {
    const full = toWord - fromWord + 1 === LONGEST_LINE
    if (!full && !SENTENCE_END.test(text) && toWord < words.length - 1) return
    lines.push({ fromWord, toWord, text: textOf(words.slice(fromWord, toWord + 1)) })
    fromWord = toWord + 1
  })
  return lines
}

export function textOf(words: Transcript['words']): string {
  return words.map((word) => word.text).join(' ')
}
