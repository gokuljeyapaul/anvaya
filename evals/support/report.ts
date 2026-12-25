import { KNOWN_GAPS } from '../known-gaps'
import { MARKS } from '../marks'
import type { Row } from '../marks'
import type { Answered } from './ask'
import type { Check } from './check'

interface Verdict {
  says: string
  failed: boolean
}
interface Result extends Verdict {
  row: Row
  line: string
}

/** One point. Less is only rounding. */
const CLEARLY_BETTER = 0.01
const ROWS = Object.keys(MARKS) as Row[]
const percent = (score: number) => `${(Math.floor(score * 1000) / 10).toFixed(1)}%`
const columns = (job: string, recorded: string, score: string, mark: string, result: string) =>
  `  ${job.padEnd(42)}${recorded.padStart(9)}${score.padStart(8)}${mark.padStart(8)}  ${result}`

/** A short table. Below it, what fell short, with what the AI really said. */
export function report(title: string, answered: Answered[], options: { gate: boolean; showAll: boolean }) {
  const results = ROWS.map((row) => resultOf(row, answered, options.gate)).filter((result) => result !== null)
  const weak = new Set(results.filter(({ says }) => says !== 'pass' || options.showAll).map(({ row }) => row))
  const details = options.gate || options.showAll ? answered.flatMap((one) => shortfalls(one, weak)) : []
  const stale = answered
    .filter(({ missing }) => missing === 'out of date' || missing === 'not judged yet')
    .map(({ job, one, missing }) => `  ${job}, ${one.id}: ${missing ?? ''}`)
  const problems = answered.flatMap(({ problem }) => problem ?? [])
  const heading = columns('Job', 'recorded', 'score', 'mark', '')
  const text = [
    '',
    title,
    heading,
    ...results.map(({ line }) => line),
    ...stale,
    ...problems.map((problem) => `  Could not score ${problem}`),
    ...details,
  ]
  const failed = options.gate && (stale.length > 0 || problems.length > 0 || results.some((result) => result.failed))
  return { text: text.join('\n'), failed }
}

function resultOf(row: Row, answered: Answered[], gate: boolean): Result | null {
  const cases = answered.filter(({ one }) => one.rows.includes(row))
  if (cases.length === 0) return null
  const recorded = cases.filter(({ checks }) => checks.length > 0)
  const { title, mark } = MARKS[row]
  const count = `${String(recorded.length)} of ${String(cases.length)}`
  if (recorded.length === 0) {
    return {
      row,
      says: 'not recorded yet',
      failed: false,
      line: columns(title, count, '-', percent(mark), 'not recorded yet'),
    }
  }
  const score = scoreOf(recorded.flatMap(({ checks }) => checks).filter((one) => one.row === row))
  const verdict = gate ? judged(row, score) : { says: score >= mark ? 'pass' : 'under the mark', failed: false }
  const soFar = verdict.says === 'pass' && recorded.length < cases.length ? 'pass so far' : verdict.says
  return { row, ...verdict, line: columns(title, count, percent(score), percent(mark), soFar) }
}

function scoreOf(checks: Check[]): number {
  const weight = checks.reduce((sum, one) => sum + one.weight, 0)
  return checks.reduce((sum, one) => sum + one.score * one.weight, 0) / weight
}

function judged(row: Row, score: number): Verdict {
  const gap = KNOWN_GAPS[row]
  if (score >= MARKS[row].mark) return { says: gap ? 'pass. Remove it from known-gaps.ts' : 'pass', failed: false }
  if (!gap) return { says: 'BELOW THE MARK', failed: true }
  if (score < gap.floor) return { says: `BELOW THE MARK, and under its floor of ${percent(gap.floor)}`, failed: true }
  const better = score - gap.floor > CLEARLY_BETTER
  const news = better ? `. BETTER than its floor of ${percent(gap.floor)}: raise it in known-gaps.ts` : ''
  return { says: `BELOW THE MARK, known: ${gap.why}${news}`, failed: false }
}

function shortfalls({ checks, job, one }: Answered, rows: ReadonlySet<Row>): string[] {
  return checks
    .filter(({ row, score }) => rows.has(row) && one.rows.includes(row) && score < 1)
    .map(({ what, answer }) => `\n  ${job}, ${one.id}\n    Wanted: ${what}\n    Got:    ${answer}`)
}
