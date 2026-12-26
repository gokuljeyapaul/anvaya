import { fingerprint } from './gaps.js'
import { isMore } from './more-flows.js'
/** @import { Gap } from './gaps.js' */

/** @typedef {'needed' | 'not-needed' | 'breaks' | 'neither' | 'unknown'} Verdict */
/** @typedef {{ flows: { id: string, stoppedAt: number | null, help?: string }[], gaps: Gap[], error: string }} Played */

/**
 * The same screens, played with main's backend and with the pull request's. What is different between the two can only
 * come from the backend.
 *
 * @param {Played} main
 * @param {Played} own
 */
export function compare(main, own) {
  const all = [...new Set([...main.flows, ...own.flows].map(({ id }) => id))]
  const ids = all.filter((id) => !isMore(id) || isDoneIn(main, own, id))
  // Without anything built there are no flows, and that is about all of them.
  const flows = (ids.length > 0 ? ids : ['ask']).map((id) => {
    const [before, after] = [howFar(main, id), howFar(own, id)]
    const [lacked, lost] = [onlyIn(main, own, id), onlyIn(own, main, id)]
    const losesHelp = after !== null && helpIn(own, id) < helpIn(main, id)
    const verdict = losesHelp ? 'breaks' : judge(before, after, lacked, lost)
    return { id, main: before, own: after, lacked, lost, losesHelp, verdict }
  })
  // One that was played with only one of them could still turn out worse than the others.
  const order = /** @type {Verdict[]} */ (['breaks', 'needed', 'unknown', 'not-needed', 'neither'])
  const verdict = order.find((one) => flows.some((flow) => flow.verdict === one)) ?? 'unknown'
  return { verdict, filmWith: verdict === 'needed' || verdict === 'neither' ? 'own' : 'main', flows }
}

/**
 * The step where it stopped, `Infinity` for the end, 0 when it couldn't even be built, and null when nobody knows.
 *
 * @param {Played} played
 * @param {string} id
 */
function howFar({ flows, error }, id) {
  if (error !== '') return 0
  const flow = flows.find((one) => one.id === id)
  return flow ? (flow.stoppedAt ?? Infinity) : null
}

/**
 * A design needn't have each story in more-flows.js. So one only counts when both played it, and it went to its end with
 * one of them at least.
 *
 * @param {Played} main
 * @param {Played} own
 * @param {string} id
 */
function isDoneIn(main, own, id) {
  const [before, after] = [howFar(main, id), howFar(own, id)]
  return before !== null && after !== null && Math.max(before, after) === Infinity
}

/** All helplines are more than kind words, and those are more than nothing. @param {Played} played @param {string} id */
const helpIn = ({ flows }, id) => ['words', 'lines'].indexOf(flows.find((one) => one.id === id)?.help ?? '') + 1

/** @param {number | null} before @param {number | null} after @param {boolean} lacked @param {boolean} lost @returns {Verdict} */
function judge(before, after, lacked, lost) {
  if (before === null || after === null) return 'unknown'
  if (after < before || (after === before && lost)) return 'breaks'
  if (after > before || lacked) return 'needed'
  return after === Infinity ? 'not-needed' : 'neither'
}

/** Whether a request went wrong in this flow with one backend, and in no flow with the other. @param {Played} one @param {Played} other @param {string} id */
function onlyIn(one, other, id) {
  // What wasn't there to be asked proves nothing.
  if (other.error !== '') return false
  const there = new Set(other.gaps.map(fingerprint))
  return one.gaps.some((gap) => gap.flow === id && !there.has(fingerprint(gap)))
}

/**
 * What the backend can't do. With two of them, only what neither can: the rest is in the pull request, and becomes no
 * issue. When the screens can't be built with one, the other one says it all.
 *
 * @param {{ gaps: Gap[], both?: { main: Played, own: Played } | undefined }} design
 */
export function gapsOf({ gaps, both }) {
  if (!both) return gaps
  const { main, own } = both
  if (main.error !== '') return own.gaps
  if (own.error !== '') return main.gaps
  const lost = new Set(own.gaps.map(fingerprint))
  return main.gaps.filter((gap) => lost.has(fingerprint(gap)))
}
