const VERSION = /^v(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/

/** @param {unknown} text @returns {text is string} */
export const isVersion = (text) => typeof text === 'string' && VERSION.test(text)

/** @param {string} version */
const parts = (version) => (VERSION.exec(version) ?? []).slice(1).map(Number)

/** Below zero when the first one is older. @param {string} one @param {string} other */
export function compareVersions(one, other) {
  const [these, those] = [parts(one), parts(other)]
  return these.map((part, i) => part - (those[i] ?? 0)).find((difference) => difference !== 0) ?? 0
}

/** @param {unknown[]} all @returns {string | null} */
export const newestOf = (all) => all.filter(isVersion).toSorted(compareVersions).at(-1) ?? null

/**
 * The number for the next release. The middle one goes up when the contract or the database changed.
 * @param {string | null} newest of all tags, also of releases that failed, because no number is used twice
 * @param {boolean} isBig
 */
export function nextAfter(newest, isBig) {
  if (newest === null) return 'v0.1.0'
  const [major = 0, minor = 0, patch = 0] = parts(newest)
  return isBig ? `v${major}.${minor + 1}.0` : `v${major}.${minor}.${patch + 1}`
}
