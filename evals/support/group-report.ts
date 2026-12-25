import type { Language } from '@anvaya/shared'
import { GROUP_OF, GROUPS } from '../groups'
import type { Group } from '../groups'
import { MARKS } from '../marks'
import type { Row } from '../marks'
import type { Answered } from './ask'
import { leftIn } from './disputes'
import { nameOf } from './languages'
import { checksFor, percent, rangeOf, scoreOf } from './score'
import type { Range } from './score'

interface Score {
  score: number
  cases: number
  /** The row that must never fail and did, so the group is no better than that. */
  heldBy: Row | null
}
export interface GroupScore {
  group: Group
  /** How many cases there are, asked or not. */
  of: number
  /** Null when nobody has asked anything yet. */
  scored: Scored | null
}
export interface Scored extends Score {
  range: Range
  /** Checks that wait for people. */
  left: number
  weakest: { language: Language; score: number; cases: number } | null
  below: Row[]
}

const ROWS = Object.keys(MARKS) as Row[]
const rowsOf = (group: Group) => ROWS.filter((row) => GROUP_OF[row] === group)

export function groupScores(answered: Answered[]): GroupScore[] {
  return (Object.keys(GROUPS) as Group[]).flatMap((group) => {
    const rows = rowsOf(group)
    const all = answered.filter(({ one }) => one.rows.some((row) => rows.includes(row)))
    if (all.length === 0) return []
    return [{ group, of: all.length, scored: scoredOn(all, rows) }]
  })
}

function scoredOn(answered: Answered[], rows: Row[]): Scored | null {
  const all = scoreAll(answered, rows)
  if (!all) return null
  const below = rows.filter((row) => (scoreRow(answered, row)?.score ?? 1) < MARKS[row].mark)
  return {
    ...all,
    range: rangeOf(all.score, all.cases),
    weakest: weakestOf(answered, rows),
    below,
    left: leftIn(answered, rows).length,
  }
}

/** Each case counts the same. Then no better than its worst row that must never fail. */
function scoreAll(answered: Answered[], rows: Row[]): Score | null {
  const cases = answered.map((one) => checksFor(one, rows)).filter((checks) => checks.length > 0)
  if (cases.length === 0) return null
  const mean = cases.reduce((sum, checks) => sum + scoreOf(checks), 0) / cases.length
  return rows
    .filter((row) => MARKS[row].mark === 1)
    .map((row) => scoreRow(answered, row))
    .reduce<Score>((worst, one) => (one && one.score < worst.score ? one : worst), {
      score: mean,
      cases: cases.length,
      heldBy: null,
    })
}

function scoreRow(answered: Answered[], row: Row): Score | null {
  const cases = answered.map((one) => checksFor(one, [row])).filter((checks) => checks.length > 0)
  return cases.length === 0 ? null : { score: scoreOf(cases.flat()), cases: cases.length, heldBy: row }
}

/** When two are as good, the one with fewer cases, because less is known about it. */
function weakestOf(answered: Answered[], rows: Row[]): Scored['weakest'] {
  const languages = new Set(answered.flatMap(({ one }) => one.language ?? []))
  const scores = [...languages].flatMap((language) => {
    const scored = scoreAll(
      answered.filter(({ one }) => one.language === language),
      rows,
    )
    return scored ? [{ language, score: scored.score, cases: scored.cases }] : []
  })
  return scores.toSorted((a, b) => a.score - b.score || a.cases - b.cases)[0] ?? null
}

const columns = (group: string, cases: string, score: string, range: string, weakest: string, note = '') =>
  `  ${group.padEnd(22)}${cases.padStart(10)}${score.padStart(8)}  ${range.padEnd(16)}${weakest.padEnd(26)}${note}`.trimEnd()

export function groupReport(title: string, answered: Answered[]): string {
  const lines = groupScores(answered).map(({ group, of, scored }) => {
    const cases = `${String(scored?.cases ?? 0)} of ${String(of)}`
    if (!scored) return columns(GROUPS[group], cases, '-', '-', '-', 'nobody has asked yet')
    const { score, range, weakest } = scored
    const language = weakest ? `${nameOf(weakest.language)} ${percent(weakest.score)} of ${String(weakest.cases)}` : '-'
    return columns(GROUPS[group], cases, percent(score), likely(range), language, noteOn(scored))
  })
  return ['', title, columns('Group', 'cases', 'score', 'likely', 'weakest language'), ...lines].join('\n')
}

/** Outwards, so it never looks surer than it is. */
export const likely = ({ low, high }: Range) => `${String(Math.floor(low * 100))}% to ${String(Math.ceil(high * 100))}%`

export function noteOn({ heldBy, below, left }: Pick<Scored, 'heldBy' | 'below' | 'left'>): string {
  return [
    ...(heldBy ? [`no better than "${MARKS[heldBy].title}"`] : []),
    ...(below.length > 0 ? [`below the mark: ${below.map((row) => MARKS[row].title).join('; ')}`] : []),
    ...(left > 0 ? [`${String(left)} checks wait for people`] : []),
  ].join('. ')
}
