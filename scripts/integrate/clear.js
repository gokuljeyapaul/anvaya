import process from 'node:process'
import { branchNow, branchOf } from './backend.js'
import { all, askGraphQl, event, must, print, setting } from './github.js'
import { isKept, isOver, keepWhole } from './merged.js'
import { takeAway } from './release.js'
import { allOf } from './untrusted.js'

const { pull_request: pull, repository } = event()
const number = Number(pull.number)
const NOWHERE = '0'.repeat(40)
const TAKE_AWAY = `mutation ($repository: ID!, $name: GitRefname!, $before: GitObjectID!, $after: GitObjectID!) {
  updateRefs(input: { repositoryId: $repository, refUpdates: [{ name: $name, beforeOid: $before, afterOid: $after }] }) {
    clientMutationId
  }
}`

/** Our branch with its backend part goes too, unless somebody has worked there, or it has a pull request of its own. */
async function clearBranch() {
  const { whose, commit } = await branchNow(number)
  if (whose !== 'us') return
  const [owner] = setting('GITHUB_REPOSITORY').split('/')
  const from = `${owner ?? ''}:${branchOf(number).replace('heads/', '')}`
  // It would be closed with its branch.
  if ((await all(`/pulls?head=${from}&state=open`)).length > 0) return
  // Only this way does GitHub look once more whether the branch is still where we saw it.
  const { status, body } = await askGraphQl(TAKE_AWAY, {
    ...{ repository: repository.node_id, name: `refs/${branchOf(number)}` },
    ...{ before: commit, after: NOWHERE },
  })
  if (status !== 200 || body?.errors) throw new Error('GitHub didn’t take the branch away')
  print('The branch with its backend part is gone.')
}

/** @param {string | null} mergedAt */
async function clearFilms(mergedAt) {
  // First, because without a word on it the film would go too.
  if (mergedAt) await keepWhole(number, mergedAt)
  // Those of others whose time is over go at the same time, so that nothing has to run every night for it.
  const isOld = (/** @type {import('./release.js').Asset} */ asset) =>
    isOver(asset) || (asset.name.startsWith(allOf(number)) && !isKept(asset))
  print(`${String(await takeAway(isOld))} files are gone.`)
}

// It may be open again by now, with new films.
const { state, merged_at: mergedAt } = await must('GET', `/pulls/${String(number)}`)
if (state === 'closed') {
  for (const clears of [() => clearFilms(mergedAt), clearBranch]) {
    await clears().catch((/** @type {Error} */ error) => {
      print(error.message)
      process.exitCode = 1
    })
  }
} else print('It is open again, so all stays.')
