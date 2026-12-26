import { designsIn } from '../designs.js'
import { all, ask, event, must, print, say, setting } from '../github.js'
import { mayIntegrate } from './may.js'
import { settings } from './settings.js'

// Runs before any key and before any code of the pull request is anywhere near. In doubt nothing is started.
const { workflow_run: run } = event()
const number = Number(run?.pull_requests?.[0]?.number)

/** The commit that branch integrated/<number> was made from, or null. */
async function doneFor() {
  const branch = await ask('GET', `/git/ref/heads/integrated/${String(number)}`)
  if (branch.status !== 200) return null
  const made = await must('GET', `/git/commits/${String(branch.body.object.sha)}`)
  const merge = await must('GET', `/git/commits/${String(made.parents?.[0]?.sha)}`)
  return merge.parents?.[1]?.sha ?? null
}

/** How often a model was asked today, in any pull request. */
async function askedToday() {
  const today = new Date().toISOString().slice(0, 10)
  const { artifacts } = await must('GET', '/actions/artifacts?name=asked-1&per_page=100')
  return artifacts.filter((/** @type {any} */ one) => String(one.created_at).startsWith(today)).length
}

/** @returns {Promise<string>} why not, or nothing */
async function begin() {
  if (!Number.isSafeInteger(number) || number < 1) return 'It belongs to no pull request of this repository.'
  const pull = await must('GET', `/pulls/${String(number)}`)
  if (!pull.labels.some((/** @type {any} */ { name }) => name === settings.label)) return 'It has no label.'
  const asked = {
    repository: setting('GITHUB_REPOSITORY'),
    run: { sha: run.head_sha, actor: run.actor.login, triggeredBy: run.triggering_actor.login },
    pull,
    events: await all(`/issues/${String(number)}/events`),
    askedToday: await askedToday(),
    doneFor: await doneFor(),
  }
  const look = (/** @type {string} */ login) => ask('GET', `/collaborators/${encodeURIComponent(login)}/permission`)
  const may = await mayIntegrate(asked, look)
  if (!may.go) return may.why

  const designs = designsIn(await all(`/pulls/${String(number)}/files`))
  if (designs.length !== 1) return 'It changes no design, or more than one. Give each its own pull request.'
  // The pull request together with main: what was filmed, and what the model's work is put on top of.
  const commit = String(pull.merge_commit_sha)
  const merge = await ask('GET', `/git/commits/${commit}`)
  if (merge.status !== 200 || merge.body.parents?.[1]?.sha !== run.head_sha)
    return 'It can’t be merged with main as it is.'
  say({ go: 'yes', number: String(number), head: run.head_sha, commit, design: String(designs[0]) })
  return ''
}

const why = await begin()
if (why !== '') say({ go: 'no' })
print(why === '' ? `Pull request ${String(number)} may be integrated.` : `Nothing is asked. ${why}`)
