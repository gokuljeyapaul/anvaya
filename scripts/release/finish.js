import { all, attach, must, print, setting, stop, summarise } from './github.js'
import { whatAnswers } from './live.js'
import { nameOf, oursOf, stateFile, stateOf } from './releases.js'
import { LIVE, MAKER } from './settings.js'
/** @import { State } from './releases.js' */

/** Says how a deployment went, on the release and where the owners were told of it. Knows no key of what is live. */
const TRIES = 6
/** Why a made-up family didn't get to the end, when that says nothing about Anvaya. */
const HELD_UP = /** @type {Record<string, string>} */ ({
  limit: 'a daily limit is reached. Try it yourself tomorrow',
  'nobody looked': 'Sarvam didn’t answer in time. Try it yourself soon',
})
const [version, result, begun] = [setting('VERSION'), setting('RESULT'), setting('BEGUN')]
if (version === '') stop('Nothing was chosen, so nothing was touched.')

const ours = oursOf(await all('/releases'))
const release = ours.find(({ tag_name: tag }) => tag === version)
if (!release) stop(`The release ${version} is gone.`)
const now = await whatAnswers(TRIES)
// Without a word from the machine it may have died, at any moment.
const isUntouched = result === 'skipped' || begun === 'no'
const isWell = result === 'success' && now === version

const answers = ours.find(({ tag_name: tag }) => tag === now)
if (!isUntouched && now !== version) await note(release, 'failed')
// Whatever answers is live, also when this went wrong. Only the title is for people, and the file is what counts.
if (answers) {
  for (const one of ours) if (one !== answers && one !== release && stateOf(one) === 'live') await note(one, 'was live')
  if (isWell || stateOf(answers) !== 'live') await note(answers, 'live')
}

if (isWell) {
  await must('PATCH', `/releases/${release.id}`, { prerelease: false, make_latest: 'true' })
  const why = HELD_UP[setting('TRIED')]
  const said = why
    ? `**${version} is live, but was not tried to the end:** ${why}. It answers at ${LIVE}.`
    : `**${version} is live** at ${LIVE}.`
  await comment(`${said} ${seeRun()}`)
  summarise(said)
} else {
  const said = `**${version} did not go well.** ${howFar()} ${whatIsThere()}`
  await comment(`${said} ${seeRun()}`)
  stop(said)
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

/** @param {typeof ours[0]} one @param {State} state */
async function note(one, state) {
  const file = stateFile(Number(setting('GITHUB_RUN_ID')), Number(setting('GITHUB_RUN_ATTEMPT')), state)
  await attach(one, file, '{}')
  await must('PATCH', `/releases/${one.id}`, { name: nameOf(one.tag_name, state) })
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
