import { areOwners } from '../who-may.js'
import { settings } from './settings.js'

/**
 * @typedef {{
 *   repository: string,
 *   run: { sha: string, people: (string | undefined)[], isFilmed: boolean, isFresh: boolean },
 *   pull: { number: number, state: string, draft: boolean, base: { ref: string }, head: { sha: string, repo: { full_name: string } | null }, user: { login: string }, labels: { name: string }[] },
 *   events: { event: string, label?: { name: string }, actor: { login: string } | null }[],
 *   turnsToday: number,
 *   doneIn: string | null,
 * }} Asked `people` is everybody who pushed, began or began again. `doneIn` is the branch that has this commit already
 */

/**
 * Asked before anything begins, again by every job that has the key, and once more before anything is written. In doubt
 * it is no.
 * @param {Asked} asked
 * @param {Parameters<typeof areOwners>[1]} look asks GitHub what somebody may do here
 * @returns {Promise<{ go: true } | { go: false, why: string }>}
 */
export async function mayIntegrate({ repository, run, pull, events, turnsToday, doneIn }, look) {
  const puttingOn = events.filter(({ event, label }) => event === 'labeled' && label?.name === settings.label).at(-1)
  const people = [...new Set([pull.user.login, puttingOn?.actor?.login ?? '', ...run.people])]
  /** @type {[boolean, string][]} */
  const reasons = [
    [pull.head.repo?.full_name !== repository, 'It comes from another repository.'],
    [pull.state !== 'open', 'It is not open any more.'],
    [!pull.labels.some(({ name }) => name === settings.label), `It hasn't got the label ${settings.label}.`],
    [pull.draft !== true, 'It is no draft.'],
    [pull.base.ref !== 'main', 'It is meant for another branch than main, whose commits nobody has asked about.'],
    [
      !(await areOwners(people, look)),
      'Not everybody who wrote, labelled, pushed or started it is an owner of this repository.',
    ],
    [!/^[0-9a-f]{40}$/.test(run.sha), 'This is no commit.'],
    [pull.head.sha !== run.sha, 'There is a newer commit, which has its own turn.'],
    [!run.isFilmed, 'It was not filmed this time, so there is nothing to go on from.'],
    [!run.isFresh, 'This run is from another day. Start a new one by hand.'],
    [
      doneIn !== null,
      `This commit was integrated already. Delete the branch ${String(doneIn)} to ask again, if nobody needs it.`,
    ],
    [turnsToday >= settings.turnsInADay, `Models had ${String(turnsToday)} turns today, and that is enough for a day.`],
  ]
  const why = reasons.find(([applies]) => applies)?.[1]
  return why === undefined ? { go: true } : { go: false, why }
}
