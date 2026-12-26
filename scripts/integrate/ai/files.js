import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setting } from '../github.js'
import { readTried } from './tried.js'

const MOST_BYTES = 2_000_000

/** A file that another job left, or null. Never through a link. @param {string[]} parts */
export function readLeft(...parts) {
  const path = join(setting('WORK'), ...parts)
  const about = lstatSync(path, { throwIfNoEntry: false })
  return about?.isFile() && about.size <= MOST_BYTES ? readFileSync(path, 'utf8') : null
}

/**
 * What came of this round. There is one film for the whole run, so it is this round's only when its player went well.
 * @param {Pick<import('./round.js').State, 'round' | 'changes'>} state
 * @param {Record<string, string>} design
 * @param {string} played how the job that played it ended
 */
export function triedIn({ round, changes }, design, played) {
  const film = (/** @type {string} */ name) => (played === 'success' ? readLeft('film', name) : null)
  return readTried({
    design: setting('DESIGN'),
    code: Object.values({ ...design, ...changes }).join('\n'),
    result: film('result.json'),
    errors: film('errors.txt'),
    checked: readLeft(`checked-${String(round)}`, 'checked.json'),
  })
}

/**
 * The remarks about the backend part, or null when nobody was asked. Only read as words.
 * @returns {{ remarks: import('./remarks.js').Remark[] | null, isWhole: boolean, call: object } | null}
 */
export function remarksLeft() {
  const text = readLeft('remarks', 'remarks.json')
  if (text === null) return null
  const { remarks, isWhole, call } = JSON.parse(text)
  return { remarks: Array.isArray(remarks) ? remarks : null, isWhole: isWhole === true, call: call ?? {} }
}

/**
 * What the round before left. It passed through a run that also ran the pull request's code, so only its shape is
 * believed, and whoever uses `changes` asks the rules again.
 * @param {number} round
 * @returns {import('./round.js').State | null}
 */
export function stateAfter(round) {
  const text = readLeft(`asked-${String(round)}`, 'state.json')
  if (text === null) return null
  const state = JSON.parse(text)
  const { calls, changes, needs, problems, before } = state
  const areTexts = (/** @type {unknown[]} */ all) => all.every((one) => typeof one === 'string')
  const isOurs =
    [calls, needs, problems, before].every(Array.isArray) &&
    areTexts([...needs, ...problems]) &&
    changes !== null &&
    typeof changes === 'object' &&
    areTexts(Object.values(changes))
  if (!isOurs) throw new Error('The round before left something that is not ours')
  return { ...state, round }
}
