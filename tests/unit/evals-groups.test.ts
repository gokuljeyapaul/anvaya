import type { Language } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { GROUP_OF, GROUPS } from '../../evals/groups'
import type { Row } from '../../evals/marks'
import { optionsFrom } from '../../evals/options'
import type { Answered } from '../../evals/support/ask'
import { check } from '../../evals/support/check'
import { groupReport, groupScores } from '../../evals/support/group-report'
import { rangeOf } from '../../evals/support/score'

let made = 0
/** One case of one row, that went this well. */
function answered(row: Row, score: number | null, language: Language = 'en-IN'): Answered {
  made += 1
  const id = `case-${String(made)}`
  return {
    provider: 'sarvam',
    job: 'made-up',
    one: { id, language, rows: [row], paise: 0, run: () => Promise.resolve([]) },
    traces: [],
    checks: score === null ? [] : [check(row, 'something', score, 'an answer')],
  }
}
const times = (count: number, make: () => Answered) => Array.from({ length: count }, make)
const only = (all: Answered[]) => {
  const [first] = groupScores(all)
  if (!first?.scored) throw new Error('Nothing was scored')
  return { group: first.group, ...first.scored }
}

describe('the range of a score', () => {
  // From Wilson's formula, worked out by hand.
  it.each([
    [1, 3, 0.4385, 1],
    [1, 300, 0.9873, 1],
    [0, 5, 0, 0.4345],
    [0.5, 10, 0.2366, 0.7634],
  ])('%d of %d cases lies between %d and %d', (score, cases, low, high) => {
    const range = rangeOf(score, cases)
    expect(range.low).toBeCloseTo(low, 3)
    expect(range.high).toBeCloseTo(high, 3)
  })
})

describe('a group', () => {
  it('is never better than its worst row that must not fail', () => {
    const all = [...times(9, () => answered('heard', 1)), answered('dictatedAdded', 1), answered('dictatedAdded', 0)]
    expect(only(all)).toMatchObject({ group: 'hears', score: 0.5, cases: 2, heldBy: 'dictatedAdded' })
  })

  it('counts each case once, however many checks it has', () => {
    const wordy = answered('captions', 1)
    wordy.checks = [...Array(9).keys()].map(() => check('captions', 'something', 1, 'an answer'))
    expect(only([wordy, answered('captions', 0)]).score).toBe(0.5)
  })

  it('names its weakest language, and the one we know least about when all are as good', () => {
    const all = [answered('captions', 1), answered('captions', 0.4, 'hi-IN'), answered('captions', 0.6, 'ta-IN')]
    expect(only(all).weakest).toEqual({ language: 'hi-IN', score: 0.4, cases: 1 })
    const alike = [...times(3, () => answered('captions', 1)), answered('captions', 1, 'te-IN')]
    expect(only(alike).weakest?.language).toBe('te-IN')
  })

  it('says how many of its cases were asked, and what nobody has asked is no score', () => {
    const text = groupReport('Made up', [answered('captions', 1), answered('captions', null), answered('aloud', null)])
    expect(text).toMatch(/True to the story\s+1 of 2\s+100\.0%\s+20% to 100%\s+English 100\.0% of 1/u)
    expect(text).toMatch(/Told well\s+0 of 1\s+-\s+-\s+-\s+nobody has asked yet/u)
  })

  it('says which of its rows are below their mark', () => {
    expect(groupReport('Made up', [answered('captions', 0.5)])).toContain('below the mark: Captions')
  })

  it('leaves out a check that a practice case may not count for', () => {
    const practice = answered('gentle', 0)
    practice.one = { ...practice.one, rows: [] }
    expect(groupScores([practice])).toEqual([])
  })

  it('exists for every row, and has rows', () => {
    for (const group of Object.keys(GROUPS)) expect(Object.values(GROUP_OF)).toContain(group)
  })
})

describe('choosing a part', () => {
  const all = [answered('captions', 1), answered('captions', 1, 'ta-IN'), answered('aloud', 1, 'ta-IN')]
  const chosen = (...args: string[]) => {
    const options = optionsFrom(args, all)
    if (typeof options === 'string') throw new Error(options)
    return options
  }

  it('is by group, by language, or both', () => {
    expect(chosen().partOf(all)).toHaveLength(3)
    expect(chosen().isPart).toBe(false)
    expect(chosen('--group', 'true').partOf(all)).toHaveLength(2)
    expect(chosen('--language=tamil').partOf(all)).toHaveLength(2)
    expect(chosen('--language', 'ta-IN', '--group', 'told').partOf(all)).toHaveLength(1)
    expect(chosen('--group', 'told').isPart).toBe(true)
    expect(all.filter(chosen('--group', 'told').isNamed)).toHaveLength(1)
  })

  it.each([['--group'], ['--group', 'constructor'], ['--language', 'klingon'], ['--language'], ['--most', 'x']])(
    'refuses %s %s',
    (...args) => {
      expect(optionsFrom(args, all)).toMatch(/needs/u)
    },
  )
})
