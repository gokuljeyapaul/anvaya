import { writeSync } from 'node:fs'

/** What scripts/live-test.js reads. It is no output that anybody sees, so nothing else ever gets among it. */
const TO_US = 3
/** Said by tests/journeys/support/journey.ts, with one of its own reasons. */
const LEFT_OUT = 'Left out here, '
const tell = (/** @type {object} */ one) => writeSync(TO_US, `${JSON.stringify(one)}\n`)

/**
 * One line for each journey, as soon as it has ended. Whatever went wrong may name somebody, so only the request it
 * stopped at is told.
 */
export default class SaysLittle {
  /** @param {import('vitest/node').TestModule} all */
  onTestModuleCollected(all) {
    for (const journey of all.children.allTests()) if (mayRun(journey)) tell({ state: 'waiting', title: journey.name })
  }

  /** @param {import('vitest/node').TestCase} journey */
  onTestCaseResult(journey) {
    const { state, errors = [], note = '' } = journey.result()
    // It would have run, but too many before it went wrong.
    if (state === 'skipped' && !note.startsWith(LEFT_OUT) && mayRun(journey)) return
    const seconds = Math.round((journey.diagnostic()?.duration ?? 0) / 1000)
    const where =
      state === 'failed' ? whereItStopped(errors.map(({ message }) => message).join('\n')) : note.replace(LEFT_OUT, '')
    tell({ state, title: journey.name, seconds, where })
  }
}

const mayRun = (/** @type {import('vitest/node').TestCase} */ { options }) => options.mode === 'run'

function whereItStopped(/** @type {string} */ message) {
  const told = message.match(/^ {2}· /gm)?.length ?? 0
  const [, request, got] = /should (?:not )?be able to (\w+), but got (\w+)/.exec(message) ?? []
  return `after ${told} steps${request ? `, at ${request}: ${got}` : ''}`
}
