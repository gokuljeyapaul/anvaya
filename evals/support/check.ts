import type { Language } from '@anvaya/shared'
import type { Dispute, Verdict } from '../judges/panel'
import type { Row } from '../marks'
import type { Provider, Services } from './services'

/** One thing a good answer does. */
export interface Check {
  row: Row
  /** What was looked for, in words a person can read. */
  what: string
  /** From 0 to 1. */
  score: number
  weight: number
  /** What the AI really said. Printed when it falls short. */
  answer: string
  /** For people to settle. Until then it counts neither for nor against. */
  dispute?: Dispute
}

/** One AI job, asked about one story. */
export interface Case {
  id: string
  /** What it was said in, or what the answer should be in. Null when there are several. */
  language: Language | null
  /** The rows of the report it adds to. */
  rows: Row[]
  /** Kept out of sight until the threshold and wording are settled. See stories/judged.ts. */
  heldBack?: boolean
  /** Rough cost of asking Sarvam, in paise. */
  paise: number
  run: (services: Services) => Promise<Check[]>
}

export interface Job {
  id: string
  /** Who can do it here. */
  by: Provider[]
  cases: Case[]
}

export function check(row: Row, what: string, good: boolean | number, answer: string, weight = 1): Check {
  return { row, what, score: Number(good), weight, answer }
}

/** What the judges say about it. `wanted` is what they say about something good. */
export function judged(
  row: Row,
  what: string,
  { verdict, wanted }: { verdict: Verdict | undefined; wanted: boolean },
  answer: string,
  weight = 1,
): Check {
  if (!verdict) throw new Error('The judges skipped a question')
  const one = check(row, what, verdict.yes === wanted, `${answer} (${verdict.why})`, weight)
  return verdict.yes === null ? { ...one, dispute: verdict.dispute } : one
}
