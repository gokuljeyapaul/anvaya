import { all, ask } from './github.js'

/** One release holds the pictures of every open pull request, and for a while the film of a merged one, so they never go into the history of the code. */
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
    body: 'Not a version of Anvaya. integrate-it keeps its films here while a pull request is open, and its whole film for 30 days after a merge. See docs/INTEGRATE_IT.md.',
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

/** @returns {Promise<Asset[]>} */
export async function assets() {
  const id = await find()
  return id === null ? [] : all(`/releases/${id}/assets`)
}

/**
 * @typedef {{ id: number, name: string, state?: string, label?: string | null }} Asset
 * @param {(asset: Asset) => boolean} isOld
 */
export async function takeAway(isOld) {
  const old = (await assets()).filter(isOld)
  /** @type {number[]} */
  const refused = []
  for (const { id } of old) {
    const { status } = await ask('DELETE', `/releases/assets/${id}`)
    // Another run may have taken it away a moment ago.
    if (status !== 404 && (status < 200 || status > 299)) refused.push(status)
  }
  // Only now, so that one that can't go doesn't keep the others here.
  if (refused.length > 0)
    throw new Error(`GitHub answered ${String(refused[0])} to taking away ${String(refused.length)} files`)
  return old.length
}
