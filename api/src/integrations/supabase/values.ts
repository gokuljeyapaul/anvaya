import { types } from 'pg'

type Read = (text: string) => unknown
const readerOf = types.getTypeParser as (type: number) => Read

const INT8 = 20
const INT8_ARRAY = 1016
const DATE = 1082
const DATE_ARRAY = 1182
const TEXT_ARRAY = 1009

const eachOf =
  (read: Read): Read =>
  (list) =>
    (readerOf(TEXT_ARRAY)(list) as (string | null)[]).map((text) => (text === null ? null : read(text)))
/** A day has no time zone. pg would make it midnight wherever this computer is. */
const day = (text: string) => new Date(`${text}T00:00:00.000Z`)

const OURS = new Map<number, Read>([
  [INT8, Number],
  [INT8_ARRAY, eachOf(Number)],
  [DATE, day],
  [DATE_ARRAY, eachOf(day)],
])

/** Gives values the same shape as the database on the build machine does. */
export const shapes = { getTypeParser: (type: number): Read => OURS.get(type) ?? readerOf(type) }

/** pg would write a moment in this computer's own time, which is another day for a `date`. */
export function given(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(given)
  return value instanceof Date ? value.toISOString() : value
}
