import { all, ask, must } from './github.js'
import { allOf } from './untrusted.js'

/** One release holds the pictures of every open pull request, so they never go into the history of the code. */
export const TAG = 'films'

/** Its id, or null when there is none yet. */
async function find() {
  const { status, body } = await ask('GET', `/releases/tags/${TAG}`)
  if (status === 200) return Number(body.id)
  if (status === 404) return null
  throw new Error(`GitHub answered ${String(status)} about the release for films`)
}

export async function findOrMake() {
  const found = await find()
  if (found !== null) return found
  const made = await ask('POST', '/releases', {
    tag_name: TAG,
    name: 'Films of pull requests',
    body: 'Not a version of Anvaya. integrate-it keeps its films here while a pull request is open. See docs/INTEGRATE_IT.md.',
    prerelease: true,
    make_latest: 'false',
  })
  // Another run may have made it at this very moment.
  const id = made.status === 201 ? Number(made.body.id) : await find()
  if (id === null) throw new Error(`GitHub answered ${String(made.status)} to a new release`)
  return id
}

/** Of a file that didn't come completely, GitHub keeps only the name. @param {{ state?: string }} asset */
export const isWhole = ({ state }) => state !== 'starter'

/** @returns {Promise<{ id: number, name: string, state?: string }[]>} */
export async function assets() {
  const id = await find()
  return id === null ? [] : all(`/releases/${id}/assets`)
}

/** Takes away what is kept for one pull request, but not what begins like this. @param {number} number @param {string} [but] */
export async function takeAway(number, but) {
  const old = (await assets()).filter(({ name }) => name.startsWith(allOf(number)) && !(but && name.startsWith(but)))
  for (const { id } of old) await must('DELETE', `/releases/assets/${id}`)
  return old.length
}
