import { basename } from 'node:path'

/**
 * Seconds on GitHub of the tests with a real Postgres that take long. The rest take a few each.
 * These try a stop at every place, so they grow with the app.
 */
const LONG: Record<string, number> = {
  'lock-order-others.test.ts': 338,
  'gone-at-once.test.ts': 304,
  'lock-order-circles.test.ts': 232,
  'lock-order-posts.test.ts': 179,
  'lock-order-accounts.test.ts': 171,
  'lock-order-children.test.ts': 142,
  'disputes-attacks.test.ts': 92,
  'gatherings-attacked.test.ts': 88,
  'pairs-for-a-child.test.ts': 87,
  'child-cases-wait-at-once.test.ts': 83,
}
const SHORT = 8

const secondsOf = (path: string) => LONG[basename(path)] ?? SHORT

/** Every path in exactly one part, the longest first, each to the part with the least to do. */
export function partsOf(paths: string[], count: number, seconds = secondsOf): string[][] {
  const parts = Array.from({ length: count }, () => ({ seconds: 0, paths: [] as string[] }))
  const longestFirst = paths.toSorted((a, b) => seconds(b) - seconds(a) || (a < b ? -1 : 1))
  for (const path of longestFirst) {
    const least = parts.reduce((one, other) => (other.seconds < one.seconds ? other : one))
    least.paths.push(path)
    least.seconds += seconds(path)
  }
  return parts.map((part) => part.paths)
}

/** The long ones that there are, the longest first, for the test that none has another name by now. */
export const LONG_ONES = Object.keys(LONG)
