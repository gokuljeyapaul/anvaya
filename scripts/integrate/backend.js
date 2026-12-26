import { Buffer } from 'node:buffer'
import { ask, must, setting } from './github.js'
import { isRead, lookAt, split } from './split.js'

const SHA = /^[0-9a-f]{7,64}$/
const TEXTS_MAX = 60

/** Where the backend part of a pull request is. @param {number} number */
export const branchOf = (number) => `heads/backend-of/${number}`
/** Who writes it, said outright, so that we can look for it afterwards. */
export const US = { name: 'github-actions[bot]', email: '41898282+github-actions[bot]@users.noreply.github.com' }
/** What we say about our commit. With `tree` it can be seen whether it still holds what we put there. @param {number} number @param {string} tree */
export const ourWords = (number, tree) =>
  `integrate-it: the backend part of #${number}\n\nOnly api/, db/ and shared/, as they are in that pull request.\nWhat it holds: ${tree}`

/**
 * What is in that branch now. It is ours only while its newest commit is exactly as we made it. Anything else is
 * somebody's work, also when they changed our commit and kept its words.
 *
 * @param {number} number
 * @returns {Promise<{ whose: 'nobody' | 'us' | 'others', commit: string, tree: string }>}
 */
export async function branchNow(number) {
  const { status, body } = await ask('GET', `/git/ref/${branchOf(number)}`)
  if (status === 404) return { whose: 'nobody', commit: '', tree: '' }
  if (status !== 200) throw new Error(`GitHub answered ${String(status)} about the branch`)
  const commit = String(body.object.sha)
  const { message, tree, author, committer } = await must('GET', `/git/commits/${commit}`)
  const isOurs =
    String(message).trim() === ourWords(number, String(tree?.sha)) &&
    [author, committer].every((one) => one?.name === US.name && one.email === US.email)
  return { whose: isOurs ? 'us' : 'others', commit, tree: String(tree?.sha) }
}

/** What main is now. */
export async function mainNow() {
  const { object } = await must('GET', '/git/ref/heads/main')
  return String(object.sha)
}

/** @param {string} commit */
async function treeOf(commit) {
  if (!SHA.test(commit)) throw new Error('That isn’t a commit')
  const { tree, truncated } = await must('GET', `/git/trees/${commit}?recursive=1`)
  return { tree, isWhole: truncated !== true }
}

/**
 * What the pull request itself changes besides its screens. Its files are only looked at, and never run.
 *
 * @param {string} main a commit of main
 * @param {string} own the newest commit of the pull request
 */
export async function readBackend(main, own) {
  const { merge_base_commit: base } = await must('GET', `/compare/${main}...${own}`)
  const [before, now, is] = await Promise.all([base.sha, main, own].map((sha) => treeOf(String(sha))))
  if (!before || !now || !is) throw new Error('A tree is missing')
  const trees = { before: before.tree, main: now.tree, own: is.tree }
  const parts = split(trees)
  const paths = [...parts.backend.map(({ path }) => path), ...parts.clash, ...parts.tests].filter(isRead)
  /** @type {Record<string, string>} */
  const texts = {}
  for (const { path, sha } of [...trees.main, ...trees.own]) {
    if (!paths.includes(path) || sha in texts || Object.keys(texts).length >= TEXTS_MAX) continue
    texts[sha] = Buffer.from(String((await must('GET', `/git/blobs/${sha}`)).content), 'base64').toString()
  }
  return {
    ...parts,
    seen: lookAt({ ...parts, ...trees, texts }),
    isWhole: [before, now, is].every((one) => one.isWhole),
  }
}

/**
 * What the usual checks said about this commit the last time, null when they haven't run, and `unknown` when GitHub
 * doesn't say.
 *
 * @param {string} commit
 */
export async function verified(commit) {
  const { status, body } = await ask('GET', `/commits/${commit}/check-runs?check_name=verify&per_page=100`)
  if (status !== 200) return { how: 'unknown', url: '' }
  const ours = `${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}/actions/runs/`
  const runs = body.check_runs.flatMap((/** @type {any} */ one) => {
    const url = String(one.html_url)
    const [, run, job] = (url.startsWith(ours) && /^(\d+)\/job\/(\d+)$/.exec(url.slice(ours.length))) || []
    return one.name === 'verify' && run
      ? [{ how: String(one.conclusion ?? ''), url, run: Number(run), job: Number(job) }]
      : []
  })
  // GitHub numbers them as they begin, and running one again gives it a new number.
  const [last] = runs.toSorted((/** @type {any} */ a, /** @type {any} */ b) => b.job - a.job || b.run - a.run)
  return last ? { how: last.how, url: last.url } : null
}
