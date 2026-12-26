import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hasNoNames, isNotThere } from './comment.js'
import { FLOWS } from './flows.js'
import { ALL } from './more-flows.js'
import { isNeeded } from './tour/parts.js'
import { readResult } from './untrusted.js'
/** @import { Design, Flow } from './untrusted.js' */

const RESULT_MAX = 500_000

/** What the job that played it says that happened, or null. @param {string} folder */
export function resultIn(folder) {
  try {
    const file = join(folder, 'result.json')
    const about = lstatSync(file)
    return about.isFile() && about.size <= RESULT_MAX ? readResult(readFileSync(file, 'utf8')) : null
  } catch {
    return null
  }
}

/** Only flows that we know, so these names are all ours. @param {Flow} flow */
const isFilmed = (flow) => ALL.some(({ id }) => id === flow.id) && !isNotThere(flow)

/** Whether it is a part of the whole film, as film.js decides it. @param {Flow} flow */
const isInWhole = (flow) => !hasNoNames(flow) && !FLOWS.some(({ id, apart }) => id === flow.id && apart)

/** @param {Design} design */
function ofDesign({ id, flows, tour }) {
  // Without any names, the comment only says which are missing.
  const filmed = [...(flows.every(hasNoNames) ? [] : flows.filter(isFilmed)), ...tour]
  const each = filmed.flatMap((flow) => [
    `${id}-${flow.id}.mp4`,
    `${id}-${flow.id}.gif`,
    ...flow.steps.map(({ n }) => `${id}-${flow.id}-${String(n).padStart(2, '0')}.jpg`),
  ])
  const isWhole = flows.some(isInWhole) || (tour.length > 0 && isNeeded(flows))
  return isWhole ? [...each, `${id}-whole.mp4`, `${id}-whole.vtt`] : each
}

/** Every file that the comment leads to when nothing went wrong. @param {string} folder */
export const linkedIn = (folder) => (resultIn(folder)?.designs ?? []).flatMap(ofDesign)
