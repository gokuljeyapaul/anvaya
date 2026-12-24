import type { Transcript } from '@anvaya/shared'

export interface Line {
  fromWord: number
  toWord: number
  text: string
}

export function linesOf(_words: Transcript['words']): Line[] {
  return [{ fromWord: -1, toWord: -1, text: '' }]
}
