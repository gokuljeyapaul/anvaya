import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { designCalled } from '../integrate/designs.js'

const ROOT = join(import.meta.dirname, '../..')
/** The grey design is only for trying things out. */
const MAY_GO = ['app', 'lamp']
const FRONTS = ['teaser', 'design']

/**
 * What goes online, as online.json says. Nothing else in the repository says it.
 *
 * @typedef {{ design: { id: string, name: string, folder: string, madeOf: string[] }, isInFront: boolean }} Choice
 * `isInFront` is whether people see it at the front page. Otherwise the teaser is there, and it is behind that.
 */

/** Throws one plain sentence when that can't be. @param {string} text @returns {Choice} */
export function readChoice(text) {
  /** @type {any} */
  let said
  try {
    said = JSON.parse(text)
  } catch {
    throw new Error('online.json can’t be read. It has to look like { "design": "app", "front": "teaser" }.')
  }
  const { design: id, front } = Object(said)
  const design = MAY_GO.includes(id) ? designCalled(id) : undefined
  if (!design) throw new Error(`online.json says “${String(id)}” for the design. It has to be ${MAY_GO.join(' or ')}.`)
  if (!FRONTS.includes(front))
    throw new Error(`online.json says “${String(front)}” for the front page. It has to be ${FRONTS.join(' or ')}.`)
  const name = design.name.startsWith('The ') ? design.name : `The ${design.name.toLowerCase()}`
  return { design: { ...design, name }, isInFront: front === 'design' }
}

/** The same, and the design has to be there. */
export function chosenDesign(root = ROOT) {
  const file = join(root, 'online.json')
  const choice = readChoice(existsSync(file) ? readFileSync(file, 'utf8') : '')
  const { name, folder } = choice.design
  if (!existsSync(join(root, folder)))
    throw new Error(`${name} is chosen in online.json, but there is no folder ${folder}.`)
  return choice
}

/** For the note of a release. @param {Choice} choice */
export const whatPeopleSee = ({ design: { name }, isInFront }) =>
  isInFront
    ? `${name}, right at the front page. The teaser is only at /teaser, with its films.`
    : `The teaser is in front. ${name} is behind it, at every other address.`
