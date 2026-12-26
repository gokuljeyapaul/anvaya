import { basename } from 'node:path'

/**
 * Seconds on GitHub of the tests with a real Postgres that take long, on 26 December 2026. The rest take a few each.
 * These try a stop at every place, so they grow with the app. Three run beside each other, and each takes half as long again
 * as it would with short ones.
 */
const LONG: Record<string, number> = {
  'gone-at-once.test.ts': 371,
  'lock-order-circles.test.ts': 347,
  'lock-order-accounts.test.ts': 333,
  'lock-order-stories.test.ts': 315,
  'lock-order-posts.test.ts': 303,
  'lock-order-children.test.ts': 274,
  'pairs-for-a-child.test.ts': 235,
  'lock-order-joining.test.ts': 197,
  'lock-order-others.test.ts': 197,
  'lock-order-gatherings.test.ts': 193,
  'gatherings-attacked.test.ts': 127,
  'disputes-attacks.test.ts': 117,
  'lock-order-parents.test.ts': 113,
  'child-cases-wait-at-once.test.ts': 81,
  'closed-files-at-once.test.ts': 60,
  'admins-at-once.test.ts': 35,
  'tags-at-once.test.ts': 34,
}
const SHORT = 6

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
