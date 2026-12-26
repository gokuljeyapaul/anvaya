import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setting } from '../github.js'
import { readRemarksLeft, readState } from './left.js'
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
 * Whether the film before this run shows every flow that is drawn, played to its end. Its types and lint were not
 * checked then, and `verify` does that. The pull request's own code wrote it, so it could lie: at worst nobody is asked.
 * @param {string} design
 * @param {Record<string, string>} files
 */
export const playsAlready = (design, files) =>
  readTried({
    ...{ design, code: Object.values(files).join('\n'), checked: JSON.stringify({ problems: [] }) },
    ...{ result: readLeft('film', 'result.json'), errors: readLeft('film', 'errors.txt') },
  }).ok

/** The remarks about the backend part, or null when nobody was asked. */
export function remarksLeft() {
  const text = readLeft('remarks', 'remarks.json')
  return text === null ? null : readRemarksLeft(text)
}

/**
 * What the round before left, or null. Whoever uses its `changes` asks the rules again.
 * @param {number} round
 */
export function stateAfter(round) {
  const text = readLeft(`asked-${String(round)}`, 'state.json')
  return text === null ? null : readState(text, round)
}
