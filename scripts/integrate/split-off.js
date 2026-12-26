import { mainNow, readBackend } from './backend.js'
import { ask, must, print, pullNumber, say, setting } from './github.js'
import { standingStill } from './now.js'

const number = pullNumber()
const BRANCH = `heads/backend-of/${number}`
/** How we know our own commit again. */
const FIRST_LINE = `integrate-it: the backend part of #${number}`

/** Who wrote what is in the branch: `nobody`, `us`, or `others`, whose work is never written over. */
async function whoseBranch() {
  const { status, body } = await ask('GET', `/git/ref/${BRANCH}`)
  if (status === 404) return 'nobody'
  if (status !== 200) throw new Error(`GitHub answered ${String(status)} about the branch`)
  const { message } = await must('GET', `/git/commits/${String(body.object.sha)}`)
  return String(message).split('\n')[0] === FIRST_LINE ? 'us' : 'others'
}

/**
 * Puts the backend's files on top of main, as one commit of ours. GitHub does it with what it has already, so no file of
 * the pull request comes here.
 *
 * @param {string} main
 * @returns {Promise<string>}
 */
async function splitOff(main) {
  const { backend, clash, isWhole } = await readBackend(main, setting('COMMIT'))
  // What can't be put together by whole files is for a person.
  if (backend.length === 0 || clash.length > 0 || !isWhole) return ''
  const whose = await whoseBranch()
  if (whose === 'others') return 'theirs'
  const { tree: old } = await must('GET', `/git/commits/${main}`)
  const tree = await must('POST', '/git/trees', { base_tree: old.sha, tree: backend })
  const message = `${FIRST_LINE}\n\nOnly api/, db/ and shared/, as they were at ${setting('COMMIT')}. The next push writes this anew.`
  const { sha } = await must('POST', '/git/commits', { message, tree: tree.sha, parents: [main] })
  if (whose === 'us') await must('PATCH', `/git/refs/${BRANCH}`, { sha, force: true })
  else await must('POST', '/git/refs', { ref: `refs/${BRANCH}`, sha })
  return 'ours'
}

if ((await standingStill()) === 'owners') {
  const main = await mainNow()
  const branch = await splitOff(main).catch((error) => {
    print(error.message)
    return 'failed'
  })
  say({ main, branch })
} else say({ main: '', branch: '' })
print('Done.')
