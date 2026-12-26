import { ask, must, Said, setting } from '../github.js'
import { US } from './git.js'

const MOST = 9

/** The branches a pull request may have, the first one first. @param {number} number */
const namesOf = (number) =>
  Array.from({ length: MOST }, (_, i) => `integrated/${String(number)}${i === 0 ? '' : `-${String(i + 1)}`}`)

/** Those that are there, and what they end in. @param {number} number @returns {Promise<Map<string, string>>} */
async function branchesOf(number) {
  const names = namesOf(number)
  const refs = await must('GET', `/git/matching-refs/heads/integrated/${String(number)}`)
  return new Map(
    refs
      .map((/** @type {any} */ { ref, object }) => [String(ref).replace('refs/heads/', ''), String(object.sha)])
      .filter((/** @type {[string, string]} */ [name]) => names.includes(name)),
  )
}

/**
 * The branch that has something on top of this commit already, whoever wrote it, or null.
 * @param {number} number @param {string} sha
 */
export async function doneIn(number, sha) {
  for (const [name, end] of await branchesOf(number)) {
    const { status, body } = await ask('GET', `/compare/${encodeURIComponent(sha)}...${end}`)
    if (status !== 200 && status !== 404) throw new Said(`GitHub answered ${String(status)} about a branch`)
    if (status === 200 && body.merge_base_commit?.sha === sha && body.ahead_by > 0) return name
  }
  return null
}

/**
 * Where a commit may go without taking away anybody's work: a new branch, or one that ends in a commit of ours that
 * nobody has built on or opened a pull request from. Null when there is none left.
 * @param {number} number
 * @returns {Promise<{ name: string, was: string } | null>} `was` is empty for a new one
 */
export async function placeFor(number) {
  const there = await branchesOf(number)
  for (const name of namesOf(number)) {
    const was = there.get(name)
    if (was === undefined) return { name, was: '' }
    const { author, committer } = await must('GET', `/git/commits/${was}`)
    if (author?.email !== US.EMAIL || committer?.email !== US.EMAIL) continue
    const [owner = ''] = setting('GITHUB_REPOSITORY').split('/')
    const head = encodeURIComponent(`${owner}:${name}`)
    const pulls = await must('GET', `/pulls?state=open&head=${head}`)
    if (pulls.length === 0) return { name, was }
  }
  return null
}
