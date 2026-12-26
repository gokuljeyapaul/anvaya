import { designsIn } from '../designs.js'
import { all, ask, event, must, print, say, setting } from '../github.js'
import { mayIntegrate } from './may.js'
import { settings } from './settings.js'

// Runs before any key and before any code of the pull request is anywhere near. In doubt nothing is started.
const { workflow_run: run } = event()
// After a film, or by hand with the number of a pull request.
const number = Number(run ? run.pull_requests?.[0]?.number : setting('NUMBER'))

/** The commit that branch integrated/<number> was made from, or null. */
async function doneFor() {
  const branch = await ask('GET', `/git/ref/heads/integrated/${String(number)}`)
  if (branch.status !== 200) return null
  const made = await must('GET', `/git/commits/${String(branch.body.object.sha)}`)
  return made.parents?.[0]?.sha ?? null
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
    run: run
      ? { sha: run.head_sha, actor: run.actor.login, triggeredBy: run.triggering_actor.login }
      : { sha: pull.head.sha, actor: setting('GITHUB_ACTOR'), triggeredBy: setting('GITHUB_TRIGGERING_ACTOR') },
    pull,
    events: await all(`/issues/${String(number)}/events`),
    askedToday: await askedToday(),
    doneFor: await doneFor(),
  }
  const look = (/** @type {string} */ login) => ask('GET', `/collaborators/${encodeURIComponent(login)}/permission`)
  const may = await mayIntegrate(asked, look)
  if (!may.go) return may.why

  const files = await all(`/pulls/${String(number)}/files`)
  const designs = designsIn(files)
  if (designs.length !== 1) return 'It changes no design, or more than one. Give each its own pull request.'
  const main = await must('GET', '/git/ref/heads/main')
  const { folders } = settings.remarks
  const isBackend = files.some(({ filename }) => folders.some((folder) => String(filename).startsWith(folder)))
  say({ go: 'yes', number: String(number), head: pull.head.sha, main: main.object.sha, design: String(designs[0]) })
  if (isBackend) say({ backend: 'yes' })
  return ''
}

const why = await begin()
if (why !== '') say({ go: 'no' })
print(why === '' ? `Pull request ${String(number)} may be integrated.` : `Nothing is asked. ${why}`)
