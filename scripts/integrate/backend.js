import { Buffer } from 'node:buffer'
import { ask, must, setting } from './github.js'
import { isRead, lookAt, split } from './split.js'

const SHA = /^[0-9a-f]{7,64}$/
const TEXTS_MAX = 60

/** Where the backend part of a pull request is. @param {number} number */
export const branchOf = (number) => `heads/backend-of/${number}`
/** The first line of our commit, by which we know it again. @param {number} number */
export const firstLine = (number) => `integrate-it: the backend part of #${number}`

/** Who wrote what is in that branch: `nobody`, `us`, or `others`, whose work is never lost. @param {number} number */
export async function whoseBranch(number) {
  const { status, body } = await ask('GET', `/git/ref/${branchOf(number)}`)
  if (status === 404) return 'nobody'
  if (status !== 200) throw new Error(`GitHub answered ${String(status)} about the branch`)
  const { message } = await must('GET', `/git/commits/${String(body.object.sha)}`)
  return String(message).split('\n')[0] === firstLine(number) ? 'us' : 'others'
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

/** What the usual checks said about this commit, or null when they haven't run. @param {string} commit */
export async function verified(commit) {
  const { status, body } = await ask('GET', `/commits/${commit}/check-runs?check_name=verify&per_page=100`)
  const ours = `${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}/actions/runs/`
  const run = (status === 200 ? body.check_runs : []).find(
    (/** @type {any} */ one) => one.name === 'verify' && /^[\w/]+$/.test(String(one.html_url).replace(ours, '')),
  )
  return run ? { how: String(run.conclusion ?? ''), url: String(run.html_url) } : null
}
