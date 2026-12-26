import { FLOWS } from '../flows.js'
import { readResult } from '../untrusted.js'

const LINES = 60
const LINE = 400
const FILE_MAX = 500_000

/**
 * @typedef {{ name: string, ok: boolean, stopped?: string | undefined }} Played one that isn't `ok` and never `stopped` was not played
 * @typedef {{ ok: boolean, played: number, flows: Played[], problems: string[] }} Tried
 */

/**
 * What came of a round, from files that the pull request's own code could have written. It is only ever read as words.
 * @param {{ design: string, code: string, result: string | null, errors: string | null, checked: string | null }} files
 * @returns {Tried}
 */
export function readTried({ design, code, result, errors, checked }) {
  const wrong = problemsIn(checked)
  const played = result === null ? null : readResult(result)?.designs.find(({ id }) => id === design)
  // Nobody is asked to build the stories in more-flows.js.
  const all = (played?.flows ?? []).filter(({ id }) => FLOWS.some((flow) => flow.id === id))
  const flows = all
    .filter((flow) => isAsked(flow, code))
    .map(({ id, stoppedAt, steps }) => {
      const flow = FLOWS.find((one) => one.id === id)
      const step = flow?.steps.find(({ name }) => name === waitedFor({ stoppedAt, steps }))
      const done = stoppedAt === null ? steps.length : stoppedAt - 1
      return {
        name: flow?.title ?? id,
        ok: stoppedAt === null,
        stopped: step?.name ?? 'a step',
        says: step?.says,
        done,
      }
    })
  const missing =
    all.length === 0 ? [] : FLOWS.filter((flow) => isDrawn(flow, code) && !all.some(({ id }) => id === flow.id))
  // The time was up: that says nothing about the code, so no model hears of it.
  const broken = missing.filter(({ id }) => !(errors ?? '').includes(`${design}-${id}: the time was up`))
  const stops = [
    ...flows
      .filter(({ ok }) => !ok)
      .map(
        ({ name, stopped, says, done }) =>
          `The flow "${name}" stopped after ${String(done)} steps. It waited for data-step="${stopped}" (${says ?? ''}), which was not on the page, or could not be used.`,
      ),
    ...broken.map(({ title }) => `The flow "${title}" was not played, because something broke before its end.`),
  ]
  if (flows.length === 0) stops.push('No flow could be played: the page did not start.')
  return {
    ok: stops.length === 0 && missing.length === 0 && wrong !== null && wrong.length === 0,
    played: flows.reduce((sum, { done }) => sum + done, 0),
    flows: [
      ...flows.map(({ name, ok, stopped }) => ({ name, ok, stopped: ok ? undefined : stopped })),
      ...missing.map(({ title }) => ({ name: title, ok: false })),
    ],
    problems: [
      ...(wrong ?? ['The types and the rules for code could not be checked.']),
      ...stops,
      ...(stops.length === 0 ? [] : linesOf(errors ?? '')),
    ],
  }
}

/**
 * The step it stopped at. Steps that may be missing aren't counted, so only its name says which it is.
 * @type {(flow: { stoppedAt: number | null, steps: { n: number, name: string }[] }) => string | undefined}
 */
const waitedFor = ({ stoppedAt, steps }) => steps.find(({ n }) => n === stoppedAt)?.name

/** Whether the design draws something of this flow. @type {(flow: { steps: { name: string }[] } | undefined, code: string) => boolean} */
const isDrawn = (flow, code) =>
  flow !== undefined && flow.steps.some(({ name }) => !name.startsWith('home.') && code.includes(name))

/**
 * A designer may have drawn only some of the flows, and nobody has to add the others. Without any step names, all count.
 * Where to find help has to be shown in every design.
 * @param {import('../untrusted.js').Flow} flow
 * @param {string} code
 */
function isAsked(flow, code) {
  if (waitedFor(flow) === 'check.help') return true
  const ours = FLOWS.find(({ id }) => id === flow.id)
  return isDrawn(ours, code) || !FLOWS.some((one) => isDrawn(one, code))
}

/** @param {string} text */
const linesOf = (text) =>
  text
    .slice(0, FILE_MAX)
    .split('\n')
    .map((line) => line.trimEnd().slice(0, LINE))
    .filter((line) => line !== '')
    .slice(0, LINES)

/** Null when nobody knows. @param {string | null} checked @returns {string[] | null} */
function problemsIn(checked) {
  if (checked === null || checked.length > FILE_MAX) return null
  try {
    const { problems } = JSON.parse(checked)
    return Array.isArray(problems) ? linesOf(problems.map(String).join('\n')) : null
  } catch {
    return null
  }
}
