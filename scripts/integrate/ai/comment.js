import { plain } from '../untrusted.js'
import { count } from './left.js'
import { rupees } from './money.js'

/** How we find our own comment again. */
export const MARKER = '<!-- integrate-it-ai -->'
const MOST = 20
const MOST_REMARKS = 5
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
 * @typedef {{ commit: string, branch: string }} Pushed
 * What a model, a design or a program said goes through `plain`, so nobody is called and nothing opens.
 * @typedef {{ remarks: import('./remarks.js').Remark[] | null, isWhole: boolean }} Backend
 * @typedef {{ run: number, isExact: boolean }} Paid what this run paid, in rupees, as GitHub has it
 * @param {{ repository: string, pushed: Pushed | null, best: Round | null, last: State | null, backend?: Backend | null, why?: string, paid?: Paid | null }} all
 *   `why` says, in our own words, why a round that gave something isn't in a branch
 */
export function commentFor({ repository, pushed, best, last, backend = null, why = '', paid = null }) {
  const design = last ? aboutDesign({ repository, pushed, best, last, why }) : []
  const parts = [MARKER, ...design, ...(backend ? aboutBackend(backend) : []), ...aboutMoney(paid)]
  return parts.join('\n\n').slice(0, MOST_LETTERS) + '\n'
}

/** @param {{ repository: string, pushed: Pushed | null, best: Round | null, last: State, why: string }} all */
function aboutDesign({ repository, pushed, best, last, why }) {
  const address = `https://github.com/${repository}`
  const from = last.sha.slice(0, 7)
  const what = pushed
    ? `A model connected the screens at ${from} to the backend. Its work is in [\`${pushed.branch}\`](${address}/tree/${pushed.branch}): see [what it changed](${address}/commit/${pushed.commit}). Nothing was merged, and this pull request is as it was. The owners decide.`
    : `${why || `No model could connect the screens at ${from}.`} This pull request is as it was.`
  const problems = best ? (best.tried?.problems ?? []) : last.problems
  return [
    '## integrate-it: connected by a model',
    what,
    ...played(best?.tried ?? null),
    ...listed('What went wrong', problems),
    ...listed('What the model says the backend lacks', best?.state.needs ?? []),
    asked(last.calls),
  ]
}

/** @param {Backend} backend */
function aboutBackend({ remarks, isWhole }) {
  const about =
    'A model compared the backend part with our written rules. It only advises: it approves nothing, blocks nothing and changes nothing. A person still has to read the code.'
  const said =
    remarks === null
      ? 'Its answer could not be used this time.'
      : remarks.length === 0
        ? 'It has no remarks, which doesn’t mean that all is well.'
        : remarks
            .slice(0, MOST_REMARKS)
            .map(
              ({ file, line, rule, why }) =>
                `- ${place(file)}, line ${String(Number(line))}: ${plain(why)} The rule: ${plain(rule)}`,
            )
            .join('\n')
  const part = isWhole ? [] : ['The change is long, and it read only the first part.']
  return ['## The backend part: advice only', about, said, ...part]
}

/** @param {Paid | null} paid */
const aboutMoney = (paid) =>
  paid && paid.run > 0
    ? [
        `This run cost ${paid.isExact ? 'about' : 'at most'} ${rupees(paid.run)} at Token Factory, by list price before tax.`,
      ]
    : []

/** @param {string} file */
const place = (file) => `\`${String(file).replaceAll(/[^\w./-]/g, '')}\``

/** @param {Tried | null} tried */
function played(tried) {
  if (!tried) return ['It was never played, so nobody knows whether it works.']
  if (tried.flows.length === 0) return ['It was not played, because the types or the rules for code are not right yet.']
  const lines = tried.flows.map(({ name, ok, stopped }) =>
    ok
      ? `- ${plain(name)}: works`
      : `- ${plain(name)}: ${stopped === undefined ? 'was not played' : `stops at ${plain(stopped)}`}`,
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
    ({ round, model, result, tokensIn, tokensOut, seconds }) =>
      `| ${String(count(round))} | ${plain(model)} | ${plain(result)} | ${String(count(tokensIn))} | ${String(count(tokensOut))} | ${String(count(seconds))} s |`,
  )
  const table = [
    '| Round | Model | Answer | Tokens read | Tokens written | Time |',
    '| --- | --- | --- | --- | --- | --- |',
  ]
  return `<details><summary>What was asked</summary>\n\n${[...table, ...lines].join('\n')}\n\n</details>`
}
