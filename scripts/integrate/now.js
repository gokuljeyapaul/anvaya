import { ask, event, print, setting } from './github.js'
import { isAskedFor, peopleIn, standingOf } from './who-may.js'

/** @param {string} login */
const look = (login) => ask('GET', `/collaborators/${encodeURIComponent(login)}/permission`)

/**
 * Who pushed the commit this is about, or null when GitHub can't say. A commit only names who wrote it, and anybody can
 * write any name there, so this asks for the push.
 *
 * @param {any} head
 */
async function whoPushed({ ref, sha }) {
  const { status, body } = await ask('GET', `/activity?ref=${encodeURIComponent(`refs/heads/${ref}`)}&per_page=100`)
  if (status !== 200 || !Array.isArray(body)) {
    print(`GitHub answered ${String(status)} when asked who pushed.`)
    return null
  }
  const login = body.find(({ after }) => after === sha)?.actor?.login
  return typeof login === 'string' ? login : null
}

/**
 * The pull request as it is at this moment, and what everybody behind it may do here: `owners`, `write` or `none`, or
 * `unknown` when only the one who pushed isn't known. What GitHub told the run can be weeks old when somebody runs it again, so of that only the action and the people count.
 *
 * @returns {Promise<{ standing: 'owners' | 'write' | 'none' | 'unknown', action: string, pull: any }>}
 */
export async function askNow() {
  const told = event()
  const action = told.pull_request ? told.action : 'by_hand'
  const nobody = /** @type {const} */ ({ standing: 'none', action, pull: null })
  const number = String(told.pull_request?.number ?? setting('NUMBER'))
  if (!/^\d{1,9}$/.test(number)) return nobody
  const { status, body: pull } = await ask('GET', `/pulls/${number}`)
  const asked = { action, label: told.label, sender: told.sender, pull_request: pull }
  if (status !== 200 || pull?.state !== 'open' || !isAskedFor(asked, setting('GITHUB_REPOSITORY'))) return nobody
  const people = peopleIn(asked, [setting('GITHUB_ACTOR'), setting('GITHUB_TRIGGERING_ACTOR')])
  const pushed = await whoPushed(pull.head)
  const standing = await standingOf(pushed === null ? people : [...new Set([...people, pushed])], look)
  // Everybody we know is an owner, but somebody we don't know pushed. That starts nothing, and is said.
  return { standing: standing === 'owners' && pushed === null ? 'unknown' : standing, action, pull }
}

/**
 * What everybody may do now, for a job after the first: somebody can run that alone again. `none` also when there is a
 * newer commit than the one this run is about.
 */
export async function standingStill() {
  const { standing, pull } = await askNow().catch(() => ({ standing: 'none', pull: null }))
  return pull?.head.sha === setting('COMMIT') ? standing : 'none'
}
