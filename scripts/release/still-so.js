import { appendFileSync } from 'node:fs'
import process from 'node:process'
import { whatAnswers } from './live.js'

/**
 * Looks once more, right before anything is touched: between choosing and deploying somebody may have to agree, which can
 * take days. ATTEMPT is the try of this run at which was chosen, and BEFORE what was live then.
 */
const { ATTEMPT = '', BEFORE = '', GITHUB_RUN_ATTEMPT = '', GITHUB_STEP_SUMMARY = '' } = process.env

if (ATTEMPT !== GITHUB_RUN_ATTEMPT)
  stop('This was chosen in an earlier try, and much can have changed since. Run all jobs again, not only the failed.')
const answers = await whatAnswers(1)
// When nothing answers, or nothing that says its version, it is what was chosen for.
if (answers && answers !== BEFORE)
  stop(`${answers} is live now, and it was ${BEFORE || 'nothing of ours'} when this was chosen. Run Deploy again.`)

/** @param {string} why */
function stop(why) {
  appendFileSync(GITHUB_STEP_SUMMARY, `**Stopped.** ${why} Nothing was touched.\n`)
  process.stdout.write(`${why}\n`)
  process.exit(1)
}
