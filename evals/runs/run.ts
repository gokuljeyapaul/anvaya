import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { Language } from '@anvaya/shared'
import type { Exam } from '../judges/exam'
import type { Row } from '../marks'
import type { Answered } from '../support/ask'
import type { Check } from '../support/check'
import { kept } from '../support/folders'
import { groupScores } from '../support/group-report'
import type { GroupScore } from '../support/group-report'
import type { Trace } from '../support/trace'

/** Raise it when `Run` changes, so an older run is left out and never misread. */
const FORMAT = 1

/** Everything one run saw. Git ignores it, and nothing in it is about a real family. */
export interface Run {
  format: number
  at: string
  /** Only some of the cases were chosen. */
  isPart: boolean
  /** What families get. */
  groups: GroupScore[]
  cases: CaseSeen[]
  exam: Exam
}
export interface CaseSeen {
  /** Which report it is in. */
  part: string
  job: string
  id: string
  language: Language | null
  rows: Row[]
  /** Why there is nothing to score. */
  missing: string | null
  checks: Check[]
  traces: Trace[]
}

export function seenIn(part: string, answered: Answered[]): CaseSeen[] {
  return answered.map(({ job, one, checks, traces, missing, problem }) => ({
    ...{ part, job, id: one.id, language: one.language, rows: one.rows },
    missing: missing ?? problem ?? null,
    checks: checks.filter(({ row }) => one.rows.includes(row)),
    traces,
  }))
}

export function runOf(families: Answered[], rest: Pick<Run, 'isPart' | 'cases' | 'exam'>): Run {
  return { format: FORMAT, at: new Date().toISOString(), groups: groupScores(families), ...rest }
}

/** Keeps it, and says where. */
export function keepRun(run: Run): URL {
  const folder = kept('.runs')
  mkdirSync(folder, { recursive: true })
  const file = new URL(`${run.at.replaceAll(':', '-')}.json`, folder)
  writeFileSync(file, JSON.stringify(run))
  return file
}

/** The newest that we kept. Null when there is none. */
export function lastRun(): Run | null {
  try {
    const [newest] = readdirSync(kept('.runs'))
      .filter((name) => name.endsWith('.json'))
      .toSorted()
      .toReversed()
    return newest === undefined ? null : readRun(new URL(newest, kept('.runs')))
  } catch {
    return null
  }
}

/** Null when it was written in another form than ours. */
export function readRun(file: URL | string): Run | null {
  const run = JSON.parse(readFileSync(file, 'utf8')) as Run
  return run.format === FORMAT ? run : null
}
