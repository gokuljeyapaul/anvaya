import { Said } from '../github.js'
import { plain } from '../untrusted.js'
import { settings } from './settings.js'

// What came through a run that also ran a pull request's code could be anything. Only what is checked here is used.

/** @typedef {import('./round.js').State} State */

const MODELS = [settings.ollama, settings.tokenFactory].flatMap(({ model, second }) => [model, second])
/** @param {unknown} n */
export const count = (n) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0)

/** @returns {never} */
function refuse() {
  throw new Said('The round before left something that is not ours')
}

/** @param {any} all @param {(one: any) => any} read */
const listOf = (all, read) => (Array.isArray(all) ? all.map(read) : refuse())
/** @param {any} text @returns {string} */
const textOf = (text) => (typeof text === 'string' ? text : refuse())

/** @param {any} call */
const callOf = (call) => ({
  round: count(call?.round),
  model: MODELS.includes(call?.model) ? call.model : 'another model',
  result: plain(call?.result),
  tokensIn: count(call?.tokensIn),
  tokensOut: count(call?.tokensOut),
  seconds: count(call?.seconds),
})

/** @param {any} state @returns {Omit<State, 'before' | 'round'>} */
function workOf(state) {
  const { number, sha, usable, calls, changes, needs, problems } = state ?? refuse()
  if (changes === null || typeof changes !== 'object' || Array.isArray(changes)) refuse()
  Object.values(changes).forEach(textOf)
  return {
    ...{ number: count(number), sha: textOf(sha), usable: usable === true },
    ...{ calls: listOf(calls, callOf), changes, needs: listOf(needs, textOf), problems: listOf(problems, textOf) },
  }
}

/** @param {any} tried @returns {import('./tried.js').Tried | null} */
function triedOf(tried) {
  if (tried === null) return null
  const { ok, played, flows, problems } = tried ?? refuse()
  return {
    ...{ ok: ok === true, played: count(played), problems: listOf(problems, textOf) },
    flows: listOf(flows, (flow) => ({
      name: textOf(flow?.name),
      ok: flow.ok === true,
      stopped: flow.stopped === undefined ? undefined : textOf(flow.stopped),
    })),
  }
}

/** The state that a round left, or an error when it isn't one. @param {string} text @param {number} round @returns {State} */
export function readState(text, round) {
  const state = JSON.parse(text)
  const before = listOf(state?.before, (one) => ({
    state: { ...workOf(one?.state), round: count(one.state.round) },
    tried: triedOf(one.tried),
  }))
  return { ...workOf(state), round, before }
}

/**
 * The remarks about the backend part. Anything that isn't one is as if the answer couldn't be used.
 * @param {string} text
 * @returns {{ remarks: import('./remarks.js').Remark[] | null, isWhole: boolean }}
 */
export function readRemarksLeft(text) {
  try {
    const { remarks, isWhole } = JSON.parse(text)
    const read = listOf(remarks, (one) => ({
      ...{ file: textOf(one?.file), line: count(one.line) },
      ...{ rule: textOf(one.rule), why: textOf(one.why) },
    }))
    return { remarks: read, isWhole: isWhole === true }
  } catch {
    return { remarks: null, isWhole: true }
  }
}
