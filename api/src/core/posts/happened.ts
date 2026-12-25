import type { Happened } from '@anvaya/shared'

const DAY_MS = 24 * 60 * 60 * 1000

/** SQL over `post`. Null when nobody knows. */
export const HAPPENED = `case when post.happened_year is not null then json_strip_nulls(json_build_object(
  'year', post.happened_year, 'month', post.happened_month, 'day', post.happened_day)) end`

/** Tomorrow has already begun for somebody further east. A year or a month counts from its first day. */
export function isStillToCome({ year, month = 1, day = 1 }: Happened): boolean {
  const tomorrow = new Date(Date.now() + DAY_MS)
  const [thisYear, thisMonth] = [tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1]
  return inOrder(year, month, day) > inOrder(thisYear, thisMonth, tomorrow.getUTCDate())
}

const inOrder = (year: number, month: number, day: number) => year * 10_000 + month * 100 + day
