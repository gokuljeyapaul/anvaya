import { fingerprint } from './gaps.js'
/** @import { Gap } from './gaps.js' */

const NEW_FOR_EACH_RUN = 5
/** Who writes when a workflow does. Nobody can take this name. */
const US = 'github-actions[bot]'

/** @param {any} written an issue or a comment */
export const isOurs = (written) => written?.user?.login === US && written.user.type === 'Bot'

/** Finds an issue again, whatever somebody calls it by then. @param {Gap} gap */
export const markerOf = (gap) => `<!-- integrate-it:gap:${fingerprint(gap)} -->`

/**
 * What to do about each gap: `open` has an issue to be updated, `closed` was closed by the owners and stays so, `new`
 * needs one, and `too many` waits for another run.
 *
 * @param {Gap[]} gaps
 * @param {any[]} issues all of ours, closed ones too
 * @returns {{ gap: Gap, number: number | null, what: string }[]}
 */
export function planIssues(gaps, issues) {
  let left = NEW_FOR_EACH_RUN
  return gaps.map((gap) => {
    const marker = markerOf(gap)
    const same = issues.filter((issue) => isOurs(issue) && String(issue.body ?? '').includes(marker))
    const found = same.find(({ state }) => state === 'open') ?? same[0]
    if (found) return { gap, number: found.number, what: found.state === 'open' ? 'open' : 'closed' }
    left -= 1
    return { gap, number: null, what: left >= 0 ? 'new' : 'too many' }
  })
}
