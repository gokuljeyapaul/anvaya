import { appendFileSync } from 'node:fs'
import { ask, NAME, say, stop } from '../cloudflare.js'

/**
 * What answers at Cloudflare before a release, and that again when the release isn't well.
 *
 *   node scripts/release/worker.js remember     notes it for `put-back`
 *   node scripts/release/worker.js put-back     PREVIOUS has it. Also right when nothing was deployed yet
 */
const DEPLOYMENTS = `/workers/scripts/${NAME}/deployments`
/** Cloudflare's own number for a Worker that isn't there. */
const NO_WORKER = [10007, 404]
const { PREVIOUS = '', GITHUB_OUTPUT = '' } = process.env

if (process.argv[2] === 'remember') await remember()
else if (process.argv[2] === 'put-back') await putBack()
else stop('Say remember or put-back.')

async function remember() {
  const version = await whatAnswers()
  appendFileSync(GITHUB_OUTPUT, `previous=${version ?? ''}\n`)
  say(version ? 'What is live now can be put back.' : 'Nothing is live yet, so there is nothing to put back.')
}

async function putBack() {
  if (PREVIOUS === '') return say('Nothing was live before, or nothing was touched. So nothing is put back.')
  if ((await whatAnswers()) === PREVIOUS) return say('What was live before still is.')
  const versions = [{ version_id: PREVIOUS, percentage: 100 }]
  const { ok } = await ask('POST', DEPLOYMENTS, { strategy: 'percentage', versions })
  if (!ok)
    stop(
      'What was live before could NOT be put back. At Cloudflare, open the Worker, Deployments, and choose Rollback.',
    )
  say('What was live before is back. Changes to the database stay.')
}

/** @returns {Promise<string | null>} */
async function whatAnswers() {
  const { ok, result, error } = await ask('GET', DEPLOYMENTS)
  if (!ok && NO_WORKER.includes(error)) return null
  if (!ok) stop('Cloudflare didn’t say what is live now. So nothing more was done.')
  // The newest comes first. Two at once is something that a person began by hand.
  const versions = result.deployments[0]?.versions ?? []
  if (versions.length > 1) stop('Two versions share the visitors at Cloudflare. End that first.')
  return versions[0]?.version_id ?? null
}
