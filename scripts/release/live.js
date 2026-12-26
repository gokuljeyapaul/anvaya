import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { liveOf, oursOf } from './releases.js'
import { isVersion } from './versions.js'

/** What answers at the live address. Needs no key. */
/** Only the settings of the Worker know it. This needs no library, so a job that installs nothing can ask. */
export const LIVE = addressIn(readFileSync(join(import.meta.dirname, '../../api/wrangler.jsonc'), 'utf8'))
const PAUSE_MS = 10_000
const TRIES = 12
const TIMES = 3
/** Nothing at all may be over soon. */
const TIMES_NOTHING = 6

/** Its version. Empty when it doesn't say one, and null when nothing is well there. @param {number} tries */
export async function whatAnswers(tries) {
  for (let left = tries; ; left -= 1) {
    try {
      const answer = await fetch(`${LIVE}/api/health`, { signal: AbortSignal.timeout(PAUSE_MS) })
      const { ok, version } = await answer.json()
      if (answer.ok && ok === true) return isVersion(version) ? String(version) : ''
    } catch {
      // It is asked again.
    }
    if (left <= 1) return null
    await wait(PAUSE_MS)
  }
}

/**
 * The same, but only what it said several times on end: for a moment after a change the old one may still answer. When
 * it never settles, it is whatever came last.
 */
export async function whatStays() {
  let [seen, times] = [await whatAnswers(1), 1]
  for (let tries = 1; tries < TRIES && times < (seen === null ? TIMES_NOTHING : TIMES); tries += 1) {
    await wait(PAUSE_MS)
    const now = await whatAnswers(1)
    ;[seen, times] = [now, now === seen ? times + 1 : 1]
  }
  return seen
}

/**
 * The release that people use now. The address itself knows best. When it says none of ours, what was written down counts.
 *
 * @template {import('./releases.js').Release} One
 * @param {One[]} releases
 * @returns {Promise<One | null>}
 */
export async function liveNow(releases) {
  const answers = await whatAnswers(3)
  return oursOf(releases).find(({ tag_name: tag }) => tag === answers) ?? liveOf(releases)
}

/** @param {string} settings */
function addressIn(settings) {
  const [, address] = /"WEB_ORIGIN": "(https:[^"]+)"/.exec(settings) ?? []
  if (address === undefined) throw new Error('api/wrangler.jsonc has no WEB_ORIGIN')
  return address
}
