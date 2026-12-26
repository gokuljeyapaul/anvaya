import { basename } from 'node:path'

/**
 * Seconds on GitHub of the tests with a real Postgres that take long. The rest take a few each.
 * These try a stop at every place, so they grow with the app.
 */
const LONG: Record<string, number> = {
  'gone-at-once.test.ts': 305,
  'lock-order-others.test.ts': 260,
  'lock-order-circles.test.ts': 250,
  'lock-order-posts.test.ts': 190,
  'disputes-attacks.test.ts': 135,
  'lock-order-accounts.test.ts': 110,
  'lock-order-children.test.ts': 107,
  'gatherings-attacked.test.ts': 77,
}
const SHORT = 8

const secondsOf = (path: string) => LONG[basename(path)] ?? SHORT

/** Every path in exactly one part, the longest first, each to the part with the least to do. */
export function partsOf(paths: string[], count: number): string[][] {
  const parts = Array.from({ length: count }, () => ({ seconds: 0, paths: [] as string[] }))
  const longestFirst = paths.toSorted((a, b) => secondsOf(b) - secondsOf(a) || (a < b ? -1 : 1))
  for (const path of longestFirst) {
    const least = parts.reduce((one, other) => (other.seconds < one.seconds ? other : one))
    least.paths.push(path)
    least.seconds += secondsOf(path)
  }
  return parts.map((part) => part.paths)
}

/** The long ones that there are, the longest first, for the test that none has another name by now. */
export const LONG_ONES = Object.keys(LONG)
