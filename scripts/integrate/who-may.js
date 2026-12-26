const LABEL = 'integrate-it'
const ACTIONS = ['labeled', 'synchronize', 'reopened', 'ready_for_review', 'by_hand']
/** The names people can have on GitHub. A bot's ends in "[bot]", so none of them gets through. */
const LOGIN = /^[\w-]{1,100}$/

/**
 * Whether the label is on it, and its branch is in our own repository.
 *
 * @param {any} event what GitHub tells a run
 * @param {string} home our repository
 */
export function isAskedFor(event, home) {
  const { action, label, pull_request: pull } = event ?? {}
  if (!home || !pull || !ACTIONS.includes(action)) return false
  if (pull.head?.repo?.full_name !== home) return false
  if (action === 'labeled' && label?.name !== LABEL) return false
  return Array.isArray(pull.labels) && pull.labels.some((/** @type {any} */ one) => one?.name === LABEL)
}

/**
 * Everybody this run depends on: the author, whoever began it, and whoever began it once more.
 *
 * @param {any} event
 * @param {(string | undefined)[]} others
 * @returns {(string | undefined)[]}
 */
export const peopleIn = (event, others) => [
  ...new Set([event?.pull_request?.user?.login, event?.sender?.login, ...others]),
]

/** @typedef {(login: string) => Promise<{ status: number, body: any }>} Look asks GitHub what somebody may do here */

/**
 * What all of them are at this moment: `owners`, or `write` when some only work here. Whatever isn't clear is `none`.
 *
 * @param {(string | undefined)[]} people
 * @param {Look} look
 */
export async function standingOf(people, look) {
  if (people.length === 0) return 'none'
  const all = new Set()
  for (const login of people) {
    all.add(login !== undefined && LOGIN.test(login) ? await oneOf(login, look) : 'none')
    if (all.has('none')) return 'none'
  }
  return all.has('write') ? 'write' : 'owners'
}

/** @param {string} login @param {Look} look */
async function oneOf(login, look) {
  const { status, body } = await look(login).catch(() => ({ status: 0, body: null }))
  const user = body?.user
  const isThem = user?.type === 'User' && String(user.login).toLowerCase() === login.toLowerCase()
  if (status !== 200 || !isThem) return 'none'
  if (body.permission === 'admin') return 'owners'
  return ['write', 'maintain'].includes(body.permission) ? 'write' : 'none'
}

/** @param {(string | undefined)[]} people @param {Look} look */
export const areOwners = async (people, look) => (await standingOf(people, look)) === 'owners'
