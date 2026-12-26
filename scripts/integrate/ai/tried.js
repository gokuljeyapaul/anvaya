import { FLOWS } from '../flows.js'
import { readResult } from '../untrusted.js'

const LINES = 60
const LINE = 400
const FILE_MAX = 500_000

/**
 * @typedef {{ name: string, ok: boolean, stopped?: string | undefined }} Played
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
  const flows = drawn(played?.flows ?? [], code).map(({ id, stoppedAt, steps }) => {
    const flow = FLOWS.find((one) => one.id === id)
    const step = stoppedAt === null ? undefined : flow?.steps[stoppedAt - 1]
    const done = stoppedAt === null ? steps.length : stoppedAt - 1
    return { name: flow?.title ?? id, ok: stoppedAt === null, stopped: step?.name ?? 'a step', says: step?.says, done }
  })
  const stops = flows
    .filter(({ ok }) => !ok)
    .map(
      ({ name, stopped, says, done }) =>
        `The flow "${name}" stopped after ${String(done)} steps. It waited for data-step="${stopped}" (${says ?? ''}), which was not on the page, or could not be used.`,
    )
  if (flows.length === 0) stops.push('No flow could be played: the page did not start.')
  const isPlayed = flows.length > 0 && flows.every(({ ok }) => ok)
  return {
    ok: isPlayed && wrong !== null && wrong.length === 0,
    played: flows.reduce((sum, { done }) => sum + done, 0),
    flows: flows.map(({ name, ok, stopped }) => ({ name, ok, stopped: ok ? undefined : stopped })),
    problems: [
      ...(wrong ?? ['The types and the rules for code could not be checked.']),
      ...stops,
      ...(isPlayed ? [] : linesOf(errors ?? '')),
    ],
  }
}

/**
 * A designer may have drawn only some of the flows, and nobody has to add the others. Without any step names, all count.
 * @template {{ id: string }} F
 * @param {F[]} flows
 * @param {string} code
 */
function drawn(flows, code) {
  const isIn = (/** @type {string} */ name) => !name.startsWith('home.') && code.includes(name)
  const some = flows.filter(({ id }) => FLOWS.find((flow) => flow.id === id)?.steps.some(({ name }) => isIn(name)))
  return some.length > 0 ? some : flows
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
