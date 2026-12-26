import { setTimeout as wait } from 'node:timers/promises'
import { all, must, print, setting, stop, summarise } from './github.js'
import { liveOf, nameOf, oursOf } from './releases.js'
import { LIVE, MAKER } from './settings.js'

/** Says how a deployment went, on the release and where the owners were told of it. Knows no key of what is live. */
const TRIES = 6
const PAUSE_MS = 10_000
const [version, result, hasBegun] = [setting('VERSION'), setting('RESULT'), setting('BEGUN') === 'yes']
if (version === '') stop('Nothing was chosen, so nothing was touched.')
if (!hasBegun) {
  const why = 'It stopped before anything was changed. What was live still is.'
  await comment(`${version} was not deployed. ${why} ${seeRun()}`)
  stop(why)
}

const releases = await all('/releases')
const ours = oursOf(releases)
const release = ours.find(({ tag_name: tag }) => tag === version)
if (!release) stop(`The release ${version} is gone.`)
const now = await whatAnswers()

if (result === 'success' && now === version) {
  const before = liveOf(releases)
  if (before && before.id !== release.id)
    await must('PATCH', `/releases/${before.id}`, { name: nameOf(before.tag_name, 'was live') })
  await must('PATCH', `/releases/${release.id}`, {
    name: nameOf(version, 'live'),
    prerelease: false,
    make_latest: 'true',
  })
  await comment(`**${version} is live** at ${LIVE}. ${seeRun()}`)
  summarise(`**${version} is live** at ${LIVE}.`)
} else {
  // The one that is live and was deployed anew stays the live one, when it still answers.
  if (now !== version) await must('PATCH', `/releases/${release.id}`, { name: nameOf(version, 'failed') })
  const said = `**${version} did not go well.** ${whatIsThere()} Changes to the database stay, and nothing that anybody made is lost.`
  await comment(`${said} ${seeRun()}`)
  stop(said)
}

function whatIsThere() {
  if (now === null) return `Nothing answers at ${LIVE} now. Somebody has to look.`
  if (now === '') return `Something answers at ${LIVE}, but not which version.`
  return now === version ? `It does answer at ${LIVE}, so look at the run.` : `${now} answers at ${LIVE} now.`
}

/** The version that answers. Null when nothing is well there. */
async function whatAnswers() {
  for (let tries = 1; ; tries += 1) {
    try {
      const answer = await fetch(`${LIVE}/api/health`, { signal: AbortSignal.timeout(PAUSE_MS) })
      const { ok, version: named } = await answer.json()
      if (answer.ok && ok === true) return /^v[\d.]+$/.test(named) ? String(named) : ''
    } catch {
      // It is asked again.
    }
    if (tries === TRIES) return null
    await wait(PAUSE_MS)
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
