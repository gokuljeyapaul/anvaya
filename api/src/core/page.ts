/** The last one on a page, for a list with the newest first. */
export interface Place {
  /** In microseconds, because two can come in the same millisecond. */
  at: string
  id: string
}

const WRITTEN = /^(\d{1,18})_([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/

export const microseconds = (column: string) => `(extract(epoch from ${column}) * 1000000)::bigint`

/** Undefined when it is not a place in a list. It gives nobody access, so it needs no seal. */
export function placeIn(before: string | undefined): Place | null | undefined {
  if (before === undefined) return null
  const [, at, id] = WRITTEN.exec(before) ?? []
  return at === undefined || id === undefined ? undefined : { at, id }
}

/** `rows` holds one more than was asked for, if there is one: that tells whether there is another page. */
export function pageFrom<Row extends Place>(rows: Row[], limit: number): { shown: Row[]; next: string | null } {
  const shown = rows.slice(0, limit)
  const last = shown.at(-1)
  return { shown, next: rows.length > limit && last ? `${last.at}_${last.id}` : null }
}
