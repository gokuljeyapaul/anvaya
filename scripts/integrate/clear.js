import process from 'node:process'
import { branchOf, whoseBranch } from './backend.js'
import { all, event, must, print, setting } from './github.js'
import { takeAway } from './release.js'

const number = Number(event().pull_request.number)

/** Our branch with its backend part goes too, unless somebody has worked there, or it has a pull request of its own. */
async function clearBranch() {
  if ((await whoseBranch(number)) !== 'us') return
  const [owner] = setting('GITHUB_REPOSITORY').split('/')
  const from = `${owner ?? ''}:${branchOf(number).replace('heads/', '')}`
  // It would be closed with its branch.
  if ((await all(`/pulls?head=${from}&state=open`)).length > 0) return
  await must('DELETE', `/git/refs/${branchOf(number)}`)
  print('The branch with its backend part is gone.')
}

// It may be open again by now, with new films.
const { state } = await must('GET', `/pulls/${String(number)}`)
if (state === 'closed') {
  print(`${String(await takeAway(number))} files are gone.`)
  await clearBranch().catch((/** @type {Error} */ error) => {
    print(error.message)
    process.exitCode = 1
  })
} else print('It is open again, so all stays.')
