import { fingerprint } from './gaps.js'
/** @import { Gap } from './gaps.js' */

/** @typedef {'needed' | 'not-needed' | 'breaks' | 'neither' | 'unknown'} Verdict */
/** @typedef {{ flows: { id: string, stoppedAt: number | null }[], gaps: Gap[], error: string }} Played */

/**
 * The same screens, played with main's backend and with the pull request's. What is different between the two can only
 * come from the backend.
 *
 * @param {Played} main
 * @param {Played} own
 */
export function compare(main, own) {
  const ids = [...new Set([...main.flows, ...own.flows].map(({ id }) => id))]
  // Without anything built there are no flows, and that is about all of them.
  const flows = (ids.length > 0 ? ids : ['ask']).flatMap((id) => {
    const [before, after] = [howFar(main, id), howFar(own, id)]
    if (before === null || after === null) return []
    const [lacked, lost] = [onlyIn(main, own, id), onlyIn(own, main, id)]
    return [{ id, main: before, own: after, lacked, lost, verdict: judge(before, after, lacked, lost) }]
  })
  const has = (/** @type {Verdict} */ one) => flows.some(({ verdict }) => verdict === one)
  const order = /** @type {Verdict[]} */ (['breaks', 'needed', 'not-needed', 'neither'])
  const verdict = order.find(has) ?? 'unknown'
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

/** @param {number} before @param {number} after @param {boolean} lacked @param {boolean} lost @returns {Verdict} */
function judge(before, after, lacked, lost) {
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
