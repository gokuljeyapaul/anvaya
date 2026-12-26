import { all, attach, must, print, setting, stop, summarise } from './github.js'
import { LIVE, whatStays } from './live.js'
import { isOvertaken, nameOf, oursOf, stateFile, stateOf } from './releases.js'
import { MAKER } from './settings.js'
/** @import { State } from './releases.js' */

/**
 * Says how a deployment went, where the owners were told of the release, and then on the release itself. Knows no key of
 * what is live.
 */

/** Why a made-up family didn't get to the end, when that says nothing about Anvaya. */
const HELD_UP = /** @type {Record<string, string>} */ ({
  limit: 'a daily limit is reached. Try it yourself tomorrow',
  'nobody looked': 'Sarvam didn’t answer in time. Try it yourself soon',
})
const [version, result, begun] = [setting('VERSION'), setting('RESULT'), setting('BEGUN')]
const run = Number(setting('GITHUB_RUN_ID'))
if (version === '') stop('Nothing was chosen, so nothing was touched.')

const ours = oursOf(await all('/releases'))
const release = ours.find(({ tag_name: tag }) => tag === version)
if (!release) stop(`The release ${version} is gone.`)
const now = await whatStays()
// Without a word from the machine it may have died, at any moment.
const isUntouched = result === 'skipped' || begun === 'no'
// Only the telling was run again, and another one was deployed since. What that wrote down is right.
const isOld = !isUntouched && isOvertaken(ours, run, setting('AT'))
const isWell = result === 'success' && (now === version || isOld)

// The owners come first, and one refused write never keeps the next from being tried.
const said = whatToSay()
const missed = [await isMissing(() => comment(`${said} ${seeRun()}`))]
if (!isOld) for (const work of writes()) missed.push(await isMissing(work))
if (missed.includes(true)) {
  const why = 'Something of this couldn’t be written down beside the release.'
  await isMissing(() =>
    comment(`**${why}** Run the job “tell the owners” again before anything else is deployed. ${seeRun()}`),
  )
  stop(`${said} ${why}`)
}
if (!isWell) stop(said)
summarise(said)

function whatToSay() {
  if (isOld) return `Another release was deployed after this deployment of ${version}. ${whatIsThere()}`
  if (!isWell) return `**${version} did not go well.** ${howFar()} ${whatIsThere()}`
  const why = HELD_UP[setting('TRIED')]
  if (why) return `**${version} is live, but was not tried to the end:** ${why}. It answers at ${LIVE}.`
  return `**${version} is live** at ${LIVE}.`
}

/** What to write down. Whatever answers is live, also when this went wrong. */
function writes() {
  const answers = ours.find(({ tag_name: tag }) => tag === now)
  const isNew = answers && (isWell || stateOf(answers) !== 'live')
  const over = answers ? ours.filter((one) => one !== answers && one !== release && stateOf(one) === 'live') : []
  return [
    ...(!isUntouched && now !== version ? note(release, 'failed') : []),
    ...over.flatMap((one) => note(one, 'was live')),
    ...(isNew ? note(answers, 'live') : []),
    ...(isWell ? [() => must('PATCH', `/releases/${release.id}`, { prerelease: false, make_latest: 'true' })] : []),
  ]
}

function howFar() {
  if (isUntouched) return 'It stopped before anything was changed.'
  const stays = 'Changes to the database stay, and nothing that anybody made is lost.'
  return begun === 'yes' ? stays : `Nobody knows how far it came: its machine said nothing more. ${stays}`
}

function whatIsThere() {
  if (now === null) return `Nothing answers at ${LIVE} now. Somebody has to look.`
  if (now === '') return `Something answers at ${LIVE}, but not which version.`
  return now === version ? `It does answer at ${LIVE}, so look at the run.` : `${now} answers at ${LIVE} now.`
}

/** The file counts, and the title is only for people. @param {typeof ours[0]} one @param {State} state */
function note(one, state) {
  const file = stateFile(run, Number(setting('GITHUB_RUN_ATTEMPT')), state)
  return [
    () => attach(one, file, '{}'),
    () => must('PATCH', `/releases/${one.id}`, { name: nameOf(one.tag_name, state) }),
  ]
}

/** @param {() => Promise<unknown>} work */
async function isMissing(work) {
  try {
    await work()
    return false
  } catch (error) {
    print(error instanceof Error ? error.message : 'GitHub didn’t take it.')
    return true
  }
}

function seeRun() {
  return `[The run](${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}/actions/runs/${setting('GITHUB_RUN_ID')})`
}

/** @param {string} body */
async function comment(body) {
  const issues = await all(`/issues?state=all&creator=${encodeURIComponent(MAKER)}`)
  const issue = issues.find(({ title, user }) => title === `Release ${version}` && user.login === MAKER)
  if (issue) await must('POST', `/issues/${issue.number}/comments`, { body })
  else print('The issue where the owners were told is gone, so they are not told.')
}
