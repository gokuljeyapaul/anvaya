import { AREA_NAMES } from './changes.js'
import { plain } from './plain.js'

/**
 * @typedef {import('./changes.js').Change} Change
 * @typedef {import('./score.js').Line} Line
 * @typedef {{ what: string, result: string, said: string, link?: string }} Check
 * @typedef {object} Told
 * @property {string} version
 * @property {string | null} last what it is compared with. Null for the first release
 * @property {string} commit
 * @property {string} repository its address
 * @property {string} run the address of the run that made this
 * @property {Change[]} changes
 * @property {{ broken: string[], added: string[] }} contract
 * @property {{ name: string, about: string }[]} migrations
 * @property {string} film ours, with its pictures and links
 * @property {string} see what is at the front page
 * @property {string | null} seenBefore the same with the last release
 * @property {string[]} settings
 * @property {string[]} limits
 * @property {Check[]} checks
 * @property {{ total: number, lines: Line[] }} score
 */

/** GitHub takes 125,000 letters. Longer lists are cut, never what comes after them. */
const MOST_FOR_CHANGES = 60_000
const MOST_IN_A_LIST = 40
const FEW = 3
const KINDS = /** @type {const} */ ({ new: 'New', better: 'Better', repaired: 'Repaired' })
const SECURITY = /\b(?:security|vulnerab\w*|leaks?|leaked)\b/i
const RESULTS = /** @type {Record<string, string>} */ ({
  success: 'went well',
  partly: 'partly',
  skipped: 'not tested',
  nothing: 'nothing to compare',
  failure: '**failed**',
  cancelled: '**stopped**',
})

/** For people first. Whatever somebody else wrote goes through `plain`. @param {Told} told */
export function noteOf(told) {
  const { score, last, migrations, limits } = told
  return [
    `Commit \`${told.commit}\`, put together by [this run](${told.run}).`,
    part('What people see', told.see),
    part('What’s new', brief(told)),
    part('See it', told.film),
    part(last ? `Everything since ${last}` : 'Everything so far', everything(told)),
    part('For the screens', forScreens(told.contract, last)),
    part('For the database', forDatabase(migrations, last)),
    part('Settings to save or change', list(told.settings, 'Nothing.')),
    part('What was checked', checksTable(told.checks)),
    part(`How sure we are: ${score.total} of 100`, scoreTable(score.lines)),
    part('Known limits', list(limits, 'None that we wrote down.')),
    part('After deploying', watch(told)),
    part('Going back', goingBack(told)),
  ].join('\n\n')
}

/** @param {number} count @param {string} what */
const many = (count, what) => `${count} ${what}${count === 1 ? '' : 's'}`

/** @param {string} heading @param {string} text */
const part = (heading, text) => `## ${heading}\n\n${text}`

/** @param {string[]} lines @param {string} none */
function list(lines, none) {
  if (lines.length === 0) return none
  const shown = lines.slice(0, MOST_IN_A_LIST).map((line) => `- ${plain(line)}`)
  if (lines.length > shown.length) shown.push(`- and ${lines.length - shown.length} more`)
  return shown.join('\n')
}

/** @param {Told} told */
function brief({ version, last, changes, migrations, contract }) {
  const count = (/** @type {Change['kind']} */ kind) => changes.filter((one) => one.kind === kind).length
  const forPeople = changes.filter(({ area }) => area === 'For families' || area === 'On the screen')
  const newest = forPeople.slice(0, FEW).map(({ title }) => `“${plain(title, 100)}”`)
  return [
    last
      ? `${version} brings ${many(changes.length, 'change')} since ${last}: ${count('new')} new, ${count('better')} better and ${count('repaired')} repaired.`
      : `${version} is the first release, so everything in it is new: ${changes.length} changes.`,
    ...(newest.length > 0
      ? [`The newest for families: ${newest.join(', ')}.`]
      : ['Nothing in it is for families to see.']),
    last === null
      ? 'Nothing was live before, so nothing could break.'
      : `Pages that are open go on working, with ${many(contract.added.length, 'addition')}. The database gets ${many(migrations.length, 'change')}.`,
  ].join(' ')
}

/** @param {Told} told */
function everything({ changes }) {
  // One name everywhere tells nobody anything.
  const isNamed = new Set(changes.map(({ author }) => author)).size > 1
  const lines = []
  let length = 0
  let left = 0
  for (const area of AREA_NAMES) {
    const here = changes.filter((one) => one.area === area)
    if (here.length === 0) continue
    lines.push(`### ${area}`)
    for (const kind of /** @type {const} */ (['new', 'better', 'repaired'])) {
      const these = here.filter((one) => one.kind === kind)
      if (these.length === 0) continue
      lines.push(`**${KINDS[kind]}**`)
      const shown = []
      for (const one of these) {
        const said = changeLine(one, isNamed)
        if (length + said.length > MOST_FOR_CHANGES) left += 1
        else shown.push(said)
        length += said.length
      }
      if (shown.length > 0) lines.push(shown.join('\n'))
    }
  }
  if (left > 0) lines.push(`And ${left} more, which are in the history.`)
  return lines.length > 0 ? lines.join('\n\n') : 'Nothing was merged.'
}

/** @param {Change} change @param {boolean} isNamed */
function changeLine({ number, title, author, link, families }, isNamed) {
  // The number of a pull request that isn't in this repository would lead somewhere else.
  const from = [link && `[#${number}](${link})`, isNamed && `by ${plain(author, 60)}`].filter(Boolean).join(', ')
  return `- ${plain(title, 200)}${from ? ` (${from})` : ''}${families ? `\n  ${plain(families, 400)}` : ''}`
}

/** @param {Told['contract']} contract @param {string | null} last */
function forScreens({ broken, added }, last) {
  if (last === null) return 'The first release. docs/openapi.json has every request.'
  if (broken.length > 0) return `**This breaks pages that are open:**\n\n${list(broken, '')}`
  return `Nothing was taken away.\n\n${list(added, 'Nothing was added either.')}`
}

/** @param {Told['migrations']} migrations @param {string | null} last */
function forDatabase(migrations, last) {
  if (last === null) return `${migrations.length} steps make every table.`
  const lines = migrations.map(
    ({ name, about }) => `${name.replace(/^\d+_|\.sql$/g, '').replaceAll('_', ' ')}: ${about}`,
  )
  return list(lines, 'Nothing changes.')
}

/** @param {Check[]} checks */
const checksTable = (checks) =>
  [
    '| What | How it went | |',
    '| --- | --- | --- |',
    ...checks.map(({ what, result, said, link }) => {
      const shown = RESULTS[result] ?? '**not known**'
      return `| ${what} | ${shown} | ${[plain(said), link && `[look](${link})`].filter(Boolean).join(', ')} |`
    }),
  ].join('\n')

/** @param {Line[]} lines */
const scoreTable = (lines) =>
  [
    'Fixed rules in `scripts/release/score.js` count this. Nobody guesses, and no AI is asked.',
    '',
    '| What | Points | Why | What would raise it |',
    '| --- | --- | --- | --- |',
    ...lines.map(
      ({ what, points, most, why, raise }) => `| ${what} | ${points} of ${most} | ${plain(why)} | ${raise} |`,
    ),
  ].join('\n')

/** @param {Told} told */
function watch({ migrations, changes, last }) {
  const touches = new Set(changes.flatMap(({ risky }) => risky))
  const risky = (/** @type {string} */ what) => last !== null && touches.has(what)
  return [
    '- Open the app, sign in, ask something and hear an answer.',
    '- At Cloudflare, open the Worker called `anvaya` and look at its logs for errors, now and an hour later.',
    ...(last !== null && migrations.length > 0
      ? ['- Open something old: a story, a letter and a picture from before.']
      : []),
    ...(risky('signing in') ? ['- Sign out and in again, with a passkey and with a password.'] : []),
    ...(risky('who may see what') ? ['- Look with a second account whether it sees only what it may.'] : []),
    ...(risky('what keeps people safe') ? ['- Share something made up, and see that it is looked at first.'] : []),
  ].join('\n')
}

/** Repairs that keep people safe. Going back would undo them. @param {Change[]} changes */
const safetyRepairs = (changes) =>
  changes.filter(
    ({ kind, title, risky }) =>
      SECURITY.test(title) || (kind === 'repaired' && risky.some((what) => what !== 'the database')),
  )

/** @param {Told} told */
function goingBack({ last, version, changes, see, seenBefore }) {
  if (last === null)
    return `There is nothing before ${version} to go back to. When it isn’t well, it stays as it is until a newer release is deployed.`
  const repairs = safetyRepairs(changes).map(({ title }) => title)
  return [
    `When ${version} isn’t well right after deploying, **Deploy** puts the one before back by itself.`,
    `Later, run **Deploy** with the tag \`${last}\`. It first tries whether that one still works with the database as it is now, and refuses if not. Changes to the database are never undone, and nothing that families made since is lost.`,
    ...(seenBefore !== null && seenBefore !== see ? [`People then see again what they saw before: ${seenBefore}`] : []),
    ...(repairs.length > 0
      ? [`**Think twice.** Going back undoes these repairs, which keep people safe:\n\n${list(repairs, '')}`]
      : []),
  ].join('\n\n')
}
