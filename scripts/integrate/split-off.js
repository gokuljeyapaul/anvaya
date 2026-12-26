import { US, branchNow, branchOf, mainNow, ourWords, readBackend } from './backend.js'
import { must, print, pullNumber, say, setting } from './github.js'
import { standingStill } from './now.js'

const number = pullNumber()

/**
 * Puts the backend's files on top of main, as a commit of ours. GitHub does it with what it has already, so no file of
 * the pull request comes here.
 *
 * @param {string} main
 * @returns {Promise<string>}
 */
async function splitOff(main) {
  const { backend, clash, isWhole } = await readBackend(main, setting('COMMIT'))
  // What can't be put together by whole files is for a person.
  if (backend.length === 0 || clash.length > 0 || !isWhole) return ''
  const { whose, commit, tree: there } = await branchNow(number)
  if (whose === 'others') return 'theirs'
  const { tree: old } = await must('GET', `/git/commits/${main}`)
  const { sha: tree } = await must('POST', '/git/trees', { base_tree: old.sha, tree: backend })
  if (tree === there) return 'ours'
  const message = ourWords(number, tree)
  const parents = whose === 'us' ? [commit, main] : [main]
  const { sha } = await must('POST', '/git/commits', { message, tree, parents, author: US, committer: US })
  // On top of what we saw, and never by force. If somebody has pushed meanwhile, GitHub refuses it.
  if (whose === 'us') await must('PATCH', `/git/refs/${branchOf(number)}`, { sha })
  else await must('POST', '/git/refs', { ref: `refs/${branchOf(number)}`, sha })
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
