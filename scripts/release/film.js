import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { aboutDesign, hasNoNames, isWithoutHelp, withoutHelp } from '../integrate/comment.js'
import { FLOWS } from '../integrate/flows.js'
import { readResult } from '../integrate/untrusted.js'
import { BEGINS, ENDS, filmFiles } from './film-files.js'

/** Whoever isn't well must be shown help. That is checked by itself, and nobody watches it. */
const WATCHED = FLOWS.filter(({ apart }) => !apart)
const RESULT_MAX = 500_000

/**
 * How far the app could be played, and what the note says about it.
 *
 * @param {{ design: string, folder: string, run: string, at: string | null }} where `design` is the one that goes online, `at` is where its files will be. Null when nothing
 * is released, so nothing may lead there
 * @returns {{ played: number, all: number, isMade: boolean, help: string, text: string }} `help` is how that check
 * went, as in a table
 */
export function filmOf({ design: id, folder, run, at }) {
  const none = (/** @type {string} */ why) => ({
    played: 0,
    isMade: false,
    all: WATCHED.length,
    help: 'skipped',
    text: `There is no film: ${why}`,
  })
  const design = resultIn(folder)?.designs.find((one) => one.id === id)
  if (!design || design.flows.length === 0) return none(`the app couldn’t be filmed. [The run](${run}) says why.`)
  if (design.flows.every(hasNoNames))
    return none('the app has no screens yet that can be played, or none with the step names of docs/FRONTEND.md.')

  const names = at === null ? [] : filmFiles(folder).map(({ name }) => name)
  const { short, pictures } = aboutDesign(id, design, new Map(names.map((name) => [name, `${at}/${name}`])), run)
  const played = design.flows
    .filter(({ id }) => WATCHED.some((flow) => flow.id === id))
    .filter(({ stoppedAt }) => stoppedAt === null).length
  const about = 'Made with a made-up family. The AI in it is rehearsed, and so are the voices.'
  const text = [...withoutHelp([design], [id]), about, BEGINS, ...short.slice(1), ...pictures, ENDS].join('\n\n')
  return {
    played,
    isMade: true,
    all: WATCHED.length,
    help: howIsHelp(design.flows.find(({ id }) => id === 'help')),
    text: at === null ? `${text}\n\n[The run](${run}) has the film for 7 days.` : text,
  }
}

/** @param {import('../integrate/untrusted.js').Flow | undefined} flow */
function howIsHelp(flow) {
  if (!flow) return 'skipped'
  if (isWithoutHelp(flow)) return 'failure'
  if (flow.stoppedAt !== null) return 'skipped'
  return flow.help === 'lines' ? 'success' : 'partly'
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
