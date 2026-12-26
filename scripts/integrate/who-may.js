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

/**
 * Whether each of them is an owner now. Whatever isn't a clear yes is a no.
 *
 * @param {(string | undefined)[]} people
 * @param {(login: string) => Promise<{ status: number, body: any }>} look asks GitHub what somebody may do here
 */
export async function areOwners(people, look) {
  if (people.length === 0) return false
  for (const login of people) {
    if (login === undefined || !LOGIN.test(login)) return false
    const { status, body } = await look(login).catch(() => ({ status: 0, body: null }))
    const user = body?.user
    const isThem = user?.type === 'User' && String(user.login).toLowerCase() === login.toLowerCase()
    if (status !== 200 || body?.permission !== 'admin' || !isThem) return false
  }
  return true
}
