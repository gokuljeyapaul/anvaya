import { Buffer } from 'node:buffer'
import { DESIGNS } from './designs.js'
import { isTheirs } from './put-together.js'
import { PARTS, TROUBLES } from './tour/parts.js'
/** @import { Gap } from './gaps.js' */

// What comes from the job that ran the pull request's code could be anything. Only what is checked here is used.

/** @typedef {{ n: number, name: string, says: string }} Step */
/** @typedef {{ id: string, stoppedAt: number | null, steps: Step[], help?: string }} Flow */
/** @typedef {{ flows: Flow[], gaps: Gap[], error: string }} Played with one of two backends */
/** @typedef {{ n: number, page: string, says: string, trouble: string }} Stop `page` is empty when it was something else */
/** @typedef {{ id: string, steps: Stop[] }} Part */
/** @typedef {{ id: string, flows: Flow[], gaps: Gap[], tour: Part[], pages: string[], isCut: boolean, both?: { main: Played, own: Played } }} Design */

/** When nobody knows why something couldn't be built or begun. */
export const UNKNOWN = 'It didn’t start'
const RESULT_MAX = 500_000
const WORDS_MAX = 200
const FLOWS_MAX = 12
const STEPS_MAX = 30
const GAPS_MAX = 50
const PAGES_MAX = 60
const TAKEN_MAX = 200
const MB = 1024 * 1024
const FLOW = /^[a-z]{1,20}$/
const METHOD = /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/
const ROUTE = /^\/(?!\/)[\w/:.-]{0,120}$/

/**
 * Letters, digits and ordinary punctuation in one line, so nothing in it means anything to GitHub: no mention, no link,
 * no HTML, no Markdown.
 *
 * @param {unknown} text
 */
export function plain(text) {
  if (typeof text !== 'string') return ''
  return text
    .slice(0, WORDS_MAX * 4)
    .replaceAll(/(?![\u200C\u200D])[^\p{L}\p{M}\p{Nd} .,;:?!'’"“”()/+%…–-]/gu, ' ')
    .replaceAll(/:(?=\S)/g, ' ')
    .replaceAll(/\bwww\./gi, 'www ')
    .replaceAll(/\bGH-(?=\d)/gi, 'GH ')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .slice(0, WORDS_MAX)
}

/**
 * @param {string} text the file as it came
 * @returns {{ designs: Design[], conflict: boolean, taken: string[] } | null} null when it isn't ours
 */
export function readResult(text) {
  if (text.length > RESULT_MAX) return null
  let all
  try {
    all = JSON.parse(text)
  } catch {
    return null
  }
  if (all?.version !== 1) return null
  const designs = oneOfEach(listOf(all.designs, DESIGNS.length * 4, readDesign))
  const taken = listOf(all.taken, TAKEN_MAX, (path) => (typeof path === 'string' && isTheirs(path) ? path : null))
  return { designs, conflict: all.conflict === true, taken }
}

/** @param {any} design @returns {Design | null} */
function readDesign(design) {
  if (!DESIGNS.some(({ id }) => id === design?.id)) return null
  const { flows, gaps } = readPlayed(design)
  const [main, own] = [design.both?.main, design.both?.own]
  const both = main && own ? { both: { main: readPlayed(main), own: readPlayed(own) } } : {}
  const tour = oneOfEach(listOf(design.tour, PARTS.length, readPart))
  return { id: design.id, flows, gaps, tour, pages: listOfRoutes(design.pages), isCut: design.isCut === true, ...both }
}

/** @param {any} played @returns {Played} */
function readPlayed(played) {
  const flows = oneOfEach(listOf(played.flows, 1000, readFlow)).slice(0, FLOWS_MAX)
  const gaps = listOf(played.gaps, 1000, readGap).slice(0, GAPS_MAX)
  // An error without words is still one.
  return { flows, gaps, error: played.error ? plain(played.error) || UNKNOWN : '' }
}

/** @param {any} flow @returns {Flow | null} */
function readFlow(flow) {
  // When it isn't clear where it stopped, it wasn't played. Null has to be said for "to the end".
  if (!isLike(FLOW, flow?.id) || !(flow.stoppedAt === null || isStep(flow.stoppedAt))) return null
  const steps = listOf(flow.steps, STEPS_MAX, (step) =>
    isStep(step?.n) ? { n: step.n, name: plain(step.name), says: plain(step.says) } : null,
  )
  const once = steps.filter(({ n }, i) => steps.findIndex((other) => other.n === n) === i)
  const help = ['words', 'lines'].includes(flow.help) ? { help: String(flow.help) } : {}
  return { id: flow.id, stoppedAt: flow.stoppedAt, steps: once, ...help }
}

/** @param {any} part @returns {Part | null} */
function readPart(part) {
  if (!PARTS.some(({ id }) => id === part?.id)) return null
  const steps = listOf(part.steps, STEPS_MAX, (step) => {
    if (!isStep(step?.n)) return null
    const trouble = Object.values(TROUBLES).find((one) => one === step.trouble) ?? ''
    return { n: step.n, page: isLike(ROUTE, step.name) ? step.name : '', says: plain(step.says), trouble }
  })
  return { id: part.id, steps }
}

/** Addresses of pages, each once. @param {unknown} list */
export const listOfRoutes = (list) => [
  ...new Set(listOf(list, PAGES_MAX, (route) => (isLike(ROUTE, route) ? String(route) : null))),
]

/** @param {any} gap @returns {Gap | null} */
function readGap(gap) {
  if (!isLike(FLOW, gap?.flow) || !isStep(gap.step)) return null
  const { kind, flow, step } = gap
  if (kind === 'marked') {
    const words = plain(gap.words)
    return /\p{L}/u.test(words) ? { kind, words, flow, step } : null
  }
  const { method, route, status } = gap
  const isTrue = kind === 'fails' ? status >= 500 && status <= 599 : kind === 'unknown' && [404, 405].includes(status)
  if (!isTrue || !Number.isInteger(status) || !isLike(METHOD, method) || !isLike(ROUTE, route)) return null
  return { kind, method, route, status, flow, step }
}

/** @param {RegExp} shape @param {unknown} text */
const isLike = (shape, text) => typeof text === 'string' && shape.test(text)
/** @param {unknown} n */
const isStep = (n) => Number.isInteger(n) && Number(n) >= 1 && Number(n) <= STEPS_MAX

/**
 * @template T
 * @param {unknown} list
 * @param {number} most
 * @param {(one: any) => T | null} read
 * @returns {T[]}
 */
const listOf = (list, most, read) =>
  (Array.isArray(list) ? list.slice(0, most) : []).map(read).filter((one) => one !== null)

/** @template {{ id: string }} T @param {T[]} all */
const oneOfEach = (all) => all.filter(({ id }, i) => all.findIndex((other) => other.id === id) === i)

/** What each kind of file is served as, begins with, and may weigh. @type {Record<string, any>} */
const KINDS = {
  jpg: { type: 'image/jpeg', at: 0, begins: Buffer.from([0xff, 0xd8, 0xff]), most: 2 * MB },
  gif: { type: 'image/gif', at: 0, begins: Buffer.from('GIF89a'), most: 5 * MB },
  mp4: { type: 'video/mp4', at: 4, begins: Buffer.from('ftyp'), most: 50 * MB },
  vtt: { type: 'text/vtt', at: 0, begins: Buffer.from('WEBVTT'), most: MB / 4 },
}
const NAME = new RegExp(
  `^(?:${DESIGNS.map(({ id }) => id).join('|')})-[a-z]{1,20}(?:-\\d\\d(?=\\.jpg)|(?=\\.(?:gif|mp4|vtt)))\\.(jpg|gif|mp4|vtt)$`,
)

/** What a file with this name is, or undefined when it has none of our names. @param {string} name */
export const kindOf = (name) => KINDS[NAME.exec(name)?.[1] ?? '']

/** Whether it has one of our names, and is what the name says. @param {string} name @param {Buffer} bytes */
export function isFine(name, bytes) {
  const kind = kindOf(name)
  if (!kind || bytes.length > kind.most) return false
  return bytes.subarray(kind.at, kind.at + kind.begins.length).equals(kind.begins)
}

/**
 * What it is called at GitHub: another name for each run, because browsers keep what they saw under the old one.
 *
 * @param {{ number: number, run: string }} run
 * @param {string} name
 */
export const assetName = ({ number, run }, name) => `${allOf(number)}run-${run}-${name}`

/** How everything of one pull request begins. @param {number} number */
export const allOf = (number) => `pr-${String(number)}-`
