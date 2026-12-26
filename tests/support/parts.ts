import { basename } from 'node:path'

/**
 * Seconds on GitHub of the tests with a real Postgres that take long, on 26 December 2026. The rest take a few each.
 * These try a stop at every place, so they grow with the app.
 */
const LONG: Record<string, number> = {
  'lock-order-circles.test.ts': 365,
  'lock-order-others.test.ts': 290,
  'lock-order-children.test.ts': 227,
  'lock-order-stories.test.ts': 212,
  'gone-at-once.test.ts': 203,
  'lock-order-accounts.test.ts': 192,
  'lock-order-posts.test.ts': 189,
  'pairs-for-a-child.test.ts': 165,
  'gatherings-attacked.test.ts': 101,
  'disputes-attacks.test.ts': 78,
  'child-cases-wait-at-once.test.ts': 54,
  'closed-files-at-once.test.ts': 41,
  'tags-at-once.test.ts': 25,
  'admins-at-once.test.ts': 23,
}
const SHORT = 4

export const secondsOf = (path: string) => LONG[basename(path)] ?? SHORT

/** The longest first. A part runs several files beside each other, and a long one that starts last keeps it waiting. */
export const longestFirst = (paths: string[], seconds = secondsOf) =>
  paths.toSorted((a, b) => seconds(b) - seconds(a) || (a < b ? -1 : 1))

/** Every path in exactly one part, the longest first, each to the part with the least to do. */
export function partsOf(paths: string[], count: number, seconds = secondsOf): string[][] {
  const parts = Array.from({ length: count }, () => ({ seconds: 0, paths: [] as string[] }))
  for (const path of longestFirst(paths, seconds)) {
    const least = parts.reduce((one, other) => (other.seconds < one.seconds ? other : one))
    least.paths.push(path)
    least.seconds += seconds(path)
  }
  return parts.map((part) => part.paths)
}

/** The long ones that there are, the longest first, for the test that none has another name by now. */
export const LONG_ONES = Object.keys(LONG)
