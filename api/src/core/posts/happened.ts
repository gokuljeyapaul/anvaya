import type { Happened } from '@anvaya/shared'

const DAY_MS = 24 * 60 * 60 * 1000

/** SQL over either table, for the contract's Happened. Null when nobody knows. */
export const happened = (table: 'post' | 'memory') =>
  `case when ${table}.happened_year is not null then json_strip_nulls(json_build_object(
    'year', ${table}.happened_year, 'month', ${table}.happened_month, 'day', ${table}.happened_day)) end`

/** The same as a number to sort by. "1974" comes before "June 1974", which comes before "2 June 1974". */
export const happenedOn = (table: 'post' | 'memory') =>
  `${table}.happened_year * 10000 + coalesce(${table}.happened_month, 0) * 100 + coalesce(${table}.happened_day, 0)`

/** Tomorrow has already begun for somebody further east. A year or a month counts from its first day. */
export function isStillToCome({ year, month = 1, day = 1 }: Happened): boolean {
  const tomorrow = new Date(Date.now() + DAY_MS)
  const [thisYear, thisMonth] = [tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1]
  return inOrder(year, month, day) > inOrder(thisYear, thisMonth, tomorrow.getUTCDate())
}

const inOrder = (year: number, month: number, day: number) => year * 10_000 + month * 100 + day
