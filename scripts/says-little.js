import { writeSync } from 'node:fs'

/** What scripts/live-test.js reads. It is no output that anybody sees, so nothing else ever gets among it. */
const TO_US = 3
const tell = (/** @type {object} */ one) => writeSync(TO_US, `${JSON.stringify(one)}\n`)

/**
 * One line for each journey, as soon as it has ended. Whatever went wrong may name somebody, so only the request it
 * stopped at is told.
 */
export default class SaysLittle {
  /** @param {import('vitest/node').TestCase} journey */
  onTestCaseResult(journey) {
    const { state, errors = [] } = journey.result()
    const seconds = Math.round((journey.diagnostic()?.duration ?? 0) / 1000)
    const where = state === 'failed' ? whereItStopped(errors.map(({ message }) => message).join('\n')) : ''
    tell({ state, title: journey.name, seconds, where })
  }
}

function whereItStopped(/** @type {string} */ message) {
  const told = message.match(/^ {2}· /gm)?.length ?? 0
  const [, request, got] = /should (?:not )?be able to (\w+), but got (\w+)/.exec(message) ?? []
  return `after ${told} steps${request ? `, at ${request}: ${got}` : ''}`
}
