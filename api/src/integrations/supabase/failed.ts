/** Postgres repeats whole rows in its errors. So this keeps only its code, and which rule of ours was broken. */
export class DatabaseFailed extends Error {
  override readonly name = 'DatabaseFailed'
  /** Like 23505, or ECONNREFUSED when nobody was there. */
  readonly code: string

  constructor(error: unknown) {
    const code = wordFrom(error, 'code') ?? 'unknown'
    const rule = wordFrom(error, 'constraint')
    super(`The database failed (${rule === undefined ? code : `${code}, ${rule}`})`)
    this.code = code
  }
}

function wordFrom(error: unknown, name: 'code' | 'constraint'): string | undefined {
  const value = typeof error === 'object' && error !== null && (error as Record<string, unknown>)[name]
  return typeof value === 'string' && /^\w{1,63}$/.test(value) ? value : undefined
}
