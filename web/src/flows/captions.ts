import type { Understanding } from '@anvaya/shared'

export interface Caption {
  startMs: number
  endMs: number
  /** Each with its own moment, so a tap can play just that. */
  words: { text: string; startMs: number; endMs: number }[]
  /** Made by AI, and in the language of whoever asked. Null when there is none for these words. */
  translation: string | null
}

/** What fits on a line of a phone, where no translation says where to cut. */
const WORDS_IN_A_LINE = 8

/** What AI wrote down, in lines that can follow the recording. */
export function captionsOf({ transcript, translation }: Pick<Understanding, 'transcript' | 'translation'>): Caption[] {
  const words = transcript?.words ?? []
  const parts = [...translation].sort((a, b) => a.fromWord - b.fromWord)
  const lines: Caption[] = []
  const add = (from: number, to: number, text: string | null) => {
    const mine = words.slice(from, to)
    const [first, last] = [mine[0], mine.at(-1)]
    if (first && last) lines.push({ startMs: first.startMs, endMs: last.endMs, words: mine, translation: text })
  }
  const addAlone = (from: number, to: number) => {
    for (let at = from; at < to; at += WORDS_IN_A_LINE) add(at, Math.min(at + WORDS_IN_A_LINE, to), null)
  }
  let next = 0
  for (const { fromWord, toWord, text } of parts) {
    addAlone(next, fromWord)
    add(Math.max(next, fromWord), toWord + 1, text)
    next = Math.max(next, toWord + 1)
  }
  addAlone(next, words.length)
  return lines
}

/** The line that is being said, or was said last. -1 when there is none. */
export function lineAt(lines: Pick<Caption, 'startMs'>[], atMs: number): number {
  return lines.length === 0
    ? -1
    : Math.max(
        0,
        lines.findLastIndex(({ startMs }) => startMs <= atMs),
      )
}
