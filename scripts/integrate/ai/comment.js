import { plain } from '../untrusted.js'

/** How we find our own comment again. */
export const MARKER = '<!-- integrate-it-ai -->'
const MOST = 20
const MOST_LETTERS = 60_000

/**
 * @typedef {import('./round.js').State} State
 * @typedef {import('./tried.js').Tried} Tried
 * @typedef {State['before'][number]} Round
 */

/** @param {Round['state']} state */
const hasSomething = ({ usable, changes }) => usable && Object.keys(changes).length > 0

/** The one that got furthest, and the later one when two got as far. @type {(rounds: Round[]) => Round | null} */
export function bestRound(rounds) {
  const worth = (/** @type {Round} */ { tried }) => (tried === null ? -1 : tried.played + (tried.ok ? 1000 : 0))
  return rounds
    .filter(({ state }) => hasSomething(state))
    .reduce((/** @type {Round | null} */ best, one) => (best === null || worth(one) >= worth(best) ? one : best), null)
}

/**
 * What a model, a design or a program said goes through `plain`, so nobody is called and nothing opens.
 * @param {{ repository: string, commit: string, best: Round | null, last: State, pushed: boolean }} all
 */
export function commentFor({ repository, commit, best, last, pushed }) {
  const number = String(last.number)
  const branch = `integrated/${number}`
  const address = `https://github.com/${repository}`
  const from = last.sha.slice(0, 7)
  const parts = [MARKER, '## integrate-it: connected by a model']
  if (pushed && best) {
    parts.push(
      `A model connected the screens at ${from} to the backend. Its work is in [\`${branch}\`](${address}/tree/${branch}): see [what it changed](${address}/compare/${commit}...${branch}). Nothing was merged, and this pull request is as it was. The owners decide.`,
    )
  } else parts.push(`No model could connect the screens at ${from}. This pull request is as it was.`)

  parts.push(...played(best?.tried ?? null))
  const problems = best?.tried ? best.tried.problems : best ? [] : last.problems
  parts.push(...listed('What went wrong', problems))
  parts.push(...listed('What the model says the backend lacks', best?.state.needs ?? []))
  parts.push(asked(last.calls))
  return parts.join('\n\n').slice(0, MOST_LETTERS) + '\n'
}

/** @param {Tried | null} tried */
function played(tried) {
  if (!tried) return ['It was never played, so nobody knows whether it works.']
  if (tried.flows.length === 0) return ['It was not played, because the types or the rules for code are not right yet.']
  const lines = tried.flows.map(({ name, ok, stopped }) =>
    ok ? `- ${plain(name)}: works` : `- ${plain(name)}: stops at ${plain(stopped ?? 'the start')}`,
  )
  return [`### What works\n\n${lines.join('\n')}`]
}

/** @type {(title: string, all: string[]) => string[]} */
function listed(title, all) {
  const lines = all.map(plain).filter((line) => line !== '')
  if (lines.length === 0) return []
  const more = lines.length > MOST ? [`- and ${String(lines.length - MOST)} more`] : []
  return [`### ${title}\n\n${[...lines.slice(0, MOST).map((line) => `- ${line}`), ...more].join('\n')}`]
}

/** @param {State['calls']} calls */
function asked(calls) {
  if (calls.length === 0) return 'No model was asked.'
  const lines = calls.map(
    ({ round, model, result, tokensIn = 0, tokensOut = 0, seconds = 0 }) =>
      `| ${String(round)} | ${plain(model)} | ${plain(result)} | ${String(tokensIn)} | ${String(tokensOut)} | ${String(seconds)} s |`,
  )
  const table = [
    '| Round | Model | Answer | Tokens read | Tokens written | Time |',
    '| --- | --- | --- | --- | --- | --- |',
  ]
  return `<details><summary>What was asked</summary>\n\n${[...table, ...lines].join('\n')}\n\n</details>`
}
