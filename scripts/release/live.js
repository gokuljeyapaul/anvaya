import { setTimeout as wait } from 'node:timers/promises'
import { liveOf, oursOf } from './releases.js'
import { LIVE } from './settings.js'
import { isVersion } from './versions.js'

/** What answers at the live address. Needs no key. */
const PAUSE_MS = 10_000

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
