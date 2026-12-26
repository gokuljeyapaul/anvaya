import { areOwners } from '../who-may.js'
import { settings } from './settings.js'

/**
 * @typedef {{
 *   repository: string,
 *   run: { sha: string, actor: string, triggeredBy: string },
 *   pull: { number: number, state: string, head: { sha: string, repo: { full_name: string } | null }, user: { login: string }, labels: { name: string }[] },
 *   events: { event: string, label?: { name: string }, actor: { login: string } | null }[],
 *   askedToday: number,
 *   doneFor: string | null,
 * }} Asked
 */

/**
 * Asked again here, whatever the workflow before this one found. In doubt it is no.
 * @param {Asked} asked
 * @param {Parameters<typeof areOwners>[1]} look asks GitHub what somebody may do here
 * @returns {Promise<{ go: true } | { go: false, why: string }>}
 */
export async function mayIntegrate({ repository, run, pull, events, askedToday, doneFor }, look) {
  const puttingOn = events.filter(({ event, label }) => event === 'labeled' && label?.name === settings.label).at(-1)
  const people = [pull.user.login, puttingOn?.actor?.login ?? '', run.actor, run.triggeredBy]
  /** @type {[boolean, string][]} */
  const reasons = [
    [pull.head.repo?.full_name !== repository, 'It comes from another repository.'],
    [pull.state !== 'open', 'It is not open any more.'],
    [!pull.labels.some(({ name }) => name === settings.label), `It hasn't got the label ${settings.label}.`],
    [
      !(await areOwners(people, look)),
      'Not everybody who wrote, labelled, pushed or started it is an owner of this repository.',
    ],
    [!/^[0-9a-f]{40}$/.test(run.sha), 'This is no commit.'],
    [pull.head.sha !== run.sha, 'There is a newer commit, which has its own turn.'],
    [
      doneFor === run.sha,
      `This commit was integrated already. Delete the branch integrated/${String(pull.number)} to ask again.`,
    ],
    [
      askedToday >= settings.runsInADay,
      `A model was asked ${String(askedToday)} times today, and that is enough for a day.`,
    ],
  ]
  const why = reasons.find(([applies]) => applies)?.[1]
  return why === undefined ? { go: true } : { go: false, why }
}
