/**
 * Its message is our own: kinds and numbers, never a name, a path or what an outside service said. So it may be shown
 * anywhere, even in a public log.
 */
export class PlainError extends Error {}

/** What kind of error it was, and nothing it says. */
export function kindOf(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  return /^[a-z]{1,40}$/i.test(name) ? name : 'unknown'
}
