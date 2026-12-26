import { fingerprint } from './gaps.js'
/** @import { Gap } from './gaps.js' */

const NEW_FOR_EACH_RUN = 5
const NEW_FOR_EACH_DAY = 10
const DAY_MS = 24 * 60 * 60_000
/** Who writes when a workflow does. Nobody can take this name. */
const US = 'github-actions[bot]'

/** @param {any} written an issue or a comment */
export const isOurs = (written) => written?.user?.login === US && written.user.type === 'Bot'

/** Finds an issue again, whatever somebody calls it by then. @param {Gap} gap */
export const markerOf = (gap) => `<!-- integrate-it:gap:${fingerprint(gap)} -->`

/** Every one of ours about this gap. @param {Gap} gap @param {any[]} issues */
const about = (gap, issues) => {
  const marker = markerOf(gap)
  return issues.filter((issue) => isOurs(issue) && String(issue.body ?? '').includes(marker))
}

/**
 * The older issue for the same gap, when another film opened one at the same moment as we did.
 *
 * @param {Gap} gap
 * @param {number} number ours
 * @param {any[]} issues
 */
export const olderThan = (gap, number, issues) =>
  about(gap, issues).find((issue) => issue.state === 'open' && issue.number < number)?.number

/**
 * What to do about each gap: `open` has an issue to be updated, `closed` was closed by the owners and stays so, `new`
 * needs one, and `too many` waits for another run.
 *
 * @param {Gap[]} gaps
 * @param {any[]} issues all there are, closed ones too
 * @param {number} [now]
 * @returns {{ gap: Gap, number: number | null, what: string }[]}
 */
export function planIssues(gaps, issues, now = Date.now()) {
  const today = issues.filter((one) => isOurs(one) && now - Date.parse(one.created_at) < DAY_MS).length
  let left = Math.min(NEW_FOR_EACH_RUN, NEW_FOR_EACH_DAY - today)
  return gaps.map((gap) => {
    const same = about(gap, issues)
    const found = same.find(({ state }) => state === 'open') ?? same[0]
    if (found) return { gap, number: found.number, what: found.state === 'open' ? 'open' : 'closed' }
    left -= 1
    return { gap, number: null, what: left >= 0 ? 'new' : 'too many' }
  })
}
