import type { Row } from '../marks'
import type { Answered } from './ask'
import type { Check } from './check'

export const percent = (score: number) => `${(Math.floor(score * 1000) / 10).toFixed(1)}%`

/** From 0 to 1, by weight. */
export function scoreOf(checks: Check[]): number {
  const weight = checks.reduce((sum, one) => sum + one.weight, 0)
  return checks.reduce((sum, one) => sum + one.score * one.weight, 0) / weight
}

/** What counts for these rows. A practice case is only in the rows that it may count for. */
export const checksFor = ({ checks, one }: Answered, rows: readonly Row[]): Check[] =>
  checks.filter(({ row, dispute }) => !dispute && rows.includes(row) && one.rows.includes(row))

export interface Range {
  low: number
  high: number
}

/** 19 times out of 20, it lies in here. */
const SURE = 1.96

/**
 * Where the real score may well be, after so few cases (Wilson's interval). 3 right out of 3 could still be 44%.
 * A case can be half right. Counting cases and not checks keeps ten checks on one story from looking like ten stories.
 */
export function rangeOf(score: number, cases: number): Range {
  const z = SURE ** 2 / cases
  const middle = score + z / 2
  const spread = SURE * Math.sqrt((score * (1 - score)) / cases + z / (4 * cases))
  return { low: Math.max(0, (middle - spread) / (1 + z)), high: Math.min(1, (middle + spread) / (1 + z)) }
}
