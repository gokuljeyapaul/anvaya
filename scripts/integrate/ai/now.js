import { all, ask, event, must, Said, setting } from '../github.js'
import { doneIn } from './branches.js'
import { mayIntegrate } from './may.js'
import { turnsToday, yesterday } from './turns.js'

const look = (/** @type {string} */ login) => ask('GET', `/collaborators/${encodeURIComponent(login)}/permission`)

/** Who brought this commit into the branch, or nobody. @param {any} pull @param {string} sha */
async function whoPushed(pull, sha) {
  const branch = encodeURIComponent(`refs/heads/${String(pull.head.ref)}`)
  const { status, body: pushes } = await ask('GET', `/activity?ref=${branch}&per_page=100`)
  // Said in words, because without this right nothing here ever starts.
  if (status !== 200) throw new Said(`GitHub answered ${String(status)} when asked who pushed`)
  return pushes.find((/** @type {any} */ { after }) => after === sha)?.actor?.login
}

/** Whether the run before this one really filmed, and didn't only look. @param {any} run */
async function isFilmed(run) {
  if (!run) return true
  const { jobs } = await must('GET', `/actions/runs/${String(Number(run.id))}/jobs?per_page=100`)
  return jobs.some(
    (/** @type {any} */ { name, conclusion }) => /^film\b/.test(String(name)) && conclusion !== 'skipped',
  )
}

/**
 * Asks GitHub about everything anew, whatever this run was told or found before.
 * @param {number} number
 * @param {string | null} sha the commit it is about, or null for the one that began this run
 * @param {'ask' | 'publish'} [what] asking a model costs something. Publishing comes after it, and costs nothing more
 * @returns {Promise<{ go: true, pull: any } | { go: false, why: string }>}
 */
export async function askNow(number, sha, what = 'ask') {
  if (!Number.isSafeInteger(number) || number < 1) {
    return { go: false, why: 'It belongs to no pull request of this repository.' }
  }
  const pull = await must('GET', `/pulls/${String(number)}`)
  const { workflow_run: film } = event()
  const commit = sha ?? String(film ? film.head_sha : pull.head.sha)
  const isAsking = what === 'ask'
  const people = [
    await whoPushed(pull, commit),
    // A run that is started again keeps the first name, and has the second for whoever did that.
    ...[setting('GITHUB_ACTOR'), setting('GITHUB_TRIGGERING_ACTOR')],
    ...(film ? [film.actor?.login, film.triggering_actor?.login] : []),
  ]
  const { created_at: begun } = await must('GET', `/actions/runs/${String(Number(setting('GITHUB_RUN_ID')))}`)
  const may = await mayIntegrate(
    {
      repository: setting('GITHUB_REPOSITORY'),
      run: {
        ...{ sha: commit, people },
        isFilmed: !isAsking || (await isFilmed(film)),
        isFresh: String(begun) >= yesterday(),
      },
      // Marked ready while a model works, it becomes a draft again by itself. That is no reason to throw the work away.
      pull: isAsking ? pull : { ...pull, draft: true },
      events: await all(`/issues/${String(number)}/events`),
      turnsToday: isAsking ? await turnsToday() : 0,
      doneIn: await doneIn(number, commit),
    },
    look,
  )
  return may.go ? { go: true, pull } : may
}
