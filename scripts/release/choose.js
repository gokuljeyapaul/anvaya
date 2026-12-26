import { all, must, print, setting, stop, summarise, tell } from './github.js'
import { liveNow } from './live.js'
import { isFromRelease, recordOf } from './proven.js'
import { chooseRelease } from './releases.js'

/** Which release is deployed. Only one that Release made, whose tag is still where it was. Never a branch. */
const releases = await all('/releases')
const live = await liveNow(releases)
const before = live?.tag_name ?? null
const chosen = chooseRelease(releases, setting('RELEASE').trim(), before)
if ('why' in chosen) stop(chosen.why)
const { release, back } = chosen
const version = release.tag_name

const { commit, score, last, live: tried } = await trusted(release)
const { status: onMain } = await must('GET', `/compare/${commit}...main`)
if (!['ahead', 'identical'].includes(onMain)) stop(`${version} isn’t on main, so nothing is deployed.`)

// When it isn't well, what is live now comes back on the changed database. Only Release has tried that.
if (back === null && before !== null && before !== version && last !== before)
  stop(`${version} was compared with ${last ?? 'nothing'}, and ${before} is live now. Make a new release.`)
// Going back is tried with the database of the newer one.
const newer = releases.find(({ tag_name: tag, draft }) => tag === back && !draft)
const newerCommit = newer ? (await trusted(newer)).commit : ''

print(`${version}, ${score} of 100${back ? `, going back from ${back}` : ''}`)
const goesBack = newer
  ? ` This goes back from ${back}. Read “Going back” in [its note](${newer.html_url}) first: it says what is lost.`
  : ''
summarise(`# Deploying ${version}\n\nHow sure we were: **${score} of 100**.${goesBack}\n\n${release.body}`)
tell({
  ...{ version, commit, back: back ?? '', 'back-commit': newerCommit, before: before ?? '' },
  ...{
    at: new Date().toISOString(),
    attempt: setting('GITHUB_RUN_ATTEMPT'),
    live: tried === 'went well' ? 'went well' : '',
  },
})

/** @param {import('./releases.js').Release} one */
async function trusted(one) {
  const found = await recordOf(one)
  if ('why' in found) stop(`${found.why} Nothing was touched.`)
  if (!(await isFromRelease(found.record)))
    stop(`There is no run of Release that made ${one.tag_name}, so it can’t be trusted. Make a new release.`)
  return found.record
}
