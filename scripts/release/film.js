import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { aboutDesign, hasNoNames } from '../integrate/comment.js'
import { FLOWS } from '../integrate/flows.js'
import { readResult } from '../integrate/untrusted.js'
import { BEGINS, ENDS, filmFiles } from './film-files.js'

const DESIGN = 'app'
const RESULT_MAX = 500_000

/**
 * How far the app could be played, and what the note says about it.
 *
 * @param {{ folder: string, run: string, at: string | null }} where `at` is where its files will be. Null when nothing
 * is released, so nothing may lead there
 * @returns {{ played: number, all: number, text: string }}
 */
export function filmOf({ folder, run, at }) {
  const none = (/** @type {string} */ why) => ({ played: 0, all: FLOWS.length, text: `There is no film: ${why}` })
  const design = resultIn(folder)?.designs.find(({ id }) => id === DESIGN)
  if (!design || design.flows.length === 0) return none(`the app couldn’t be filmed. [The run](${run}) says why.`)
  if (design.flows.every(hasNoNames))
    return none('the app has no screens yet that can be played, or none with the step names of docs/FRONTEND.md.')

  const names = at === null ? [] : filmFiles(folder).map(({ name }) => name)
  const { short, pictures } = aboutDesign(DESIGN, design, new Map(names.map((name) => [name, `${at}/${name}`])), run)
  const known = design.flows.filter(({ id }) => FLOWS.some((flow) => flow.id === id))
  const played = known.filter(({ stoppedAt }) => stoppedAt === null).length
  const about = 'Made with a made-up family. The AI in it is rehearsed, and so are the voices.'
  const text = [about, BEGINS, ...short.slice(1), ...pictures, ENDS].join('\n\n')
  return {
    played,
    all: FLOWS.length,
    text: at === null ? `${text}\n\n[The run](${run}) has the film for 7 days.` : text,
  }
}

/** @param {string} folder */
function resultIn(folder) {
  try {
    const file = join(folder, 'result.json')
    const found = lstatSync(file)
    return found.isFile() && found.size <= RESULT_MAX ? readResult(readFileSync(file, 'utf8')) : null
  } catch {
    return null
  }
}
