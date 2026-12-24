import type { Transcript } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { linesOf } from '../../api/src/jobs/lines'

const words = (text: string): Transcript['words'] =>
  text.split(' ').map((word, i) => ({ text: word, startMs: i, endMs: i + 1 }))

describe('caption lines', () => {
  it('ends a line at the end of a sentence', () => {
    expect(linesOf(words('Yes. Did he? No! आया। Then'))).toEqual([
      { fromWord: 0, toWord: 0, text: 'Yes.' },
      { fromWord: 1, toWord: 2, text: 'Did he?' },
      { fromWord: 3, toWord: 3, text: 'No!' },
      { fromWord: 4, toWord: 4, text: 'आया।' },
      { fromWord: 5, toWord: 5, text: 'Then' },
    ])
  })

  it('breaks a sentence that never ends', () => {
    const lines = linesOf(words(Array.from({ length: 30 }, () => 'and').join(' ')))
    expect(lines.map(({ fromWord, toWord }) => [fromWord, toWord])).toEqual([
      [0, 11],
      [12, 23],
      [24, 29],
    ])
  })

  it('has no lines for silence', () => {
    expect(linesOf([])).toEqual([])
  })
})
