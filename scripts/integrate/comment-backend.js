import { compare } from './both.js'
import { ALL } from './more-flows.js'
import { UNKNOWN } from './untrusted.js'
/** @import { Played } from './untrusted.js' */

const FILES_MAX = 10

/**
 * @typedef {{
 *   files: string[], tests: string[], byHand: string[], clash: string[], seen: string[], isWhole: boolean,
 *   branch: string, verified: { how: string, url: string } | null,
 * }} Backend what the pull request changes besides its screens. The paths are safe to repeat
 */

/** @param {string} id */
const titleOf = (id) => ALL.find((flow) => flow.id === id)?.title ?? id

/** @param {string[]} paths */
function listOf(paths) {
  const some = paths.slice(0, FILES_MAX).map((path) => (path.includes(' ') ? path : `\`${path}\``))
  const more = paths.length - some.length
  return `${some.join(', ')}${more > 0 ? ` and ${String(more)} more` : ''}`
}

/** @param {number | null} step @param {boolean} fails @param {string} error */
function howFar(step, fails, error) {
  if (step === null) return 'wasn’t played'
  if (step === 0) return `🛑 can’t be built with it${error === UNKNOWN ? '' : `: ${error}`}`
  if (step === Infinity) return fails ? 'to the end, but a request fails' : 'to the end'
  return `stops at step ${String(step)}${fails ? ', and a request fails' : ''}`
}

/** How the same screens did with each backend. @param {{ main: Played, own: Played }} both */
export function aboutBoth({ main, own }) {
  const { verdict, flows } = compare(main, own)
  const worse = flows.find((flow) => flow.verdict === 'breaks')
  const where = worse?.own && worse.own > 0 && worse.own < Infinity ? `, at step ${String(worse.own)}` : ''
  const says = {
    'not-needed': 'These screens don’t need the change to the backend. They work with `main` as it is.',
    needed: 'These screens need the change to the backend, so that goes in first. The film shows them with it.',
    breaks: `The change to the backend breaks "${titleOf(worse?.id ?? '')}"${where}. With \`main\` it does better, and the film shows that.`,
    unknown: 'The two backends couldn’t be compared in full this time, because not each flow was played with both.',
    neither: 'Something isn’t there with neither backend, so please look at the screens first.',
  }[verdict]
  const rows = flows.map(
    (flow) =>
      `| ${titleOf(flow.id)} | ${howFar(flow.main, flow.lacked, main.error)} | ${howFar(flow.own, flow.lost, own.error)}${flow.losesHelp && flow.own === Infinity ? ', but without the helplines' : ''} |`,
  )
  const table = ['| Flow | With the backend of `main` | With the one of this PR |', '| --- | --- | --- |', ...rows]
  return `**${says}**\n\n${table.join('\n')}`
}

/**
 * What comes before everything else: with the change, somebody who isn't well is no longer told whom to call.
 *
 * @param {{ main: Played, own: Played } | undefined} both
 */
export const losesHelp = (both) => both !== undefined && compare(both.main, both.own).flows.some((one) => one.losesHelp)

/** @param {Backend['verified']} verified */
function aboutChecks(verified) {
  if (!verified) return '`verify` hasn’t run for this commit. It only does for a PR that is meant for `main`.'
  const { how, url } = verified
  if (how === 'unknown') return 'GitHub didn’t say how `verify` went for this commit, so please look yourself.'
  if (how === '') return `[verify](${url}) isn’t done yet.`
  return `[verify](${url}) ${how === 'success' ? 'passed' : 'failed'} for this commit.`
}

/** @param {Backend} backend @param {string} home @param {number} number */
function aboutBranch({ files, clash, branch }, home, number) {
  const name = `\`backend-of/${String(number)}\``
  const link = `[${name}](${home}/compare/main...backend-of/${String(number)})`
  if (clash.length > 0) {
    return `It can’t be split off cleanly, because \`main\` has changed the same files since: ${listOf(clash)}. Please merge \`main\` into this branch.`
  }
  if (files.length === 0) return ''
  if (branch === 'ours')
    return `It is in a branch of its own, on top of \`main\`: ${link}. Open a PR from there to bring it in by itself. Later changes come on top. GitHub starts no checks for what a workflow writes, so then \`verify\` only runs there when you push once, after which the branch is yours, or close and open that PR.`
  if (branch === 'theirs') return `Somebody has worked on ${link}, so that stays as it is.`
  return 'It couldn’t be put into a branch of its own this time.'
}

/** @param {Backend} backend @param {string} home @param {number} number @returns {string[]} */
export function aboutBackend(backend, home, number) {
  const { files, tests, byHand, clash, seen, isWhole } = backend
  if (!isWhole)
    return ['### The backend part\n\nThere are too many files to look at, so please look at the backend yourself.']
  const all = [...new Set([...files, ...clash])]
  const lines = []
  if (all.length > 0) {
    lines.push(
      `It changes ${listOf(all)}. ${aboutBranch(backend, home, number)}`,
      aboutChecks(backend.verified),
      ...seen.slice(0, FILES_MAX),
    )
    if (seen.length > FILES_MAX) lines.push(`And ${String(seen.length - FILES_MAX)} more like these`)
    if (tests.length > 0) lines.push(`Tests stay here, because they can be for either part: ${listOf(tests)}`)
  }
  if (byHand.length > 0) lines.push(`Please look at these yourself: ${listOf(byHand)}`)
  if (lines.length === 0) return []
  const title = all.length > 0 ? '### The backend part' : '### More than screens'
  return [`${title}\n\n${lines.map((line) => `- ${line.trim()}`).join('\n')}`]
}
