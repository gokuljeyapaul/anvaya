import { chosenDesign } from './design.js'
import { all, print, setting, stop, summarise, tell } from './github.js'
import { allTags, changedSince, commitOf } from './history.js'
import { liveNow } from './live.js'
import { recordOf } from './proven.js'
import { oursOf } from './releases.js'
import { compareVersions, isVersion, newestOf, nextAfter } from './versions.js'

/** Decides which commit this is about, which release it is compared with, and which number it gets. */
const [commit, asked, isRelease] = [setting('COMMIT'), setting('VERSION').trim(), setting('WHAT') === 'release']

const { design } = chosen()
const releases = await all('/releases')
const ours = oursOf(releases)
// What people use is what must go on working. Before anything is live, the newest release has to do.
const last = (await liveNow(releases))?.tag_name ?? newestOf(ours.map(({ tag_name: tag }) => tag))
const lastOne = ours.find(({ tag_name: tag }) => tag === last)
const found = lastOne ? await recordOf(lastOne) : null
if (found && 'why' in found) stop(`This would be compared with ${last}. ${found.why}`)
const lastCommit = found?.record.commit ?? null
// Also the tags of releases that were stopped halfway. No number is used twice.
const newest = newestOf([...allTags(), ...releases.map(({ tag_name: tag }) => tag)])

const same = ours.find(({ tag_name: tag }) => commitOf(tag) === commit)
if (isRelease && same) stop(`This is ${same.tag_name} already, and nothing was merged since. Run "Deploy" with it.`)
if (asked !== '' && !isVersion(asked)) stop('A version looks like v0.2.0. Leave it empty to get the next one.')
if (asked !== '' && newest !== null && compareVersions(asked, newest) <= 0)
  stop(`The version must be above ${newest}, because no number is used twice.`)

const isBig = lastCommit !== null && changedSince(lastCommit, 'docs/openapi.json', 'db/migrations').length > 0
const version = asked === '' ? nextAfter(newest, isBig) : asked
const compared = last === null ? 'the first release, so nothing to compare with' : `compared with ${last}`
print(`${version}, ${compared}, at ${commit}`)
summarise(
  `# ${version}\n\nCommit \`${commit}\`, ${compared}. ${isRelease ? '' : '**Only checked: nothing is released.**'}`,
)
tell({ version, last: last ?? '', 'last-commit': lastCommit ?? '', design: design.id })

function chosen() {
  try {
    return chosenDesign()
  } catch (error) {
    stop(/** @type {Error} */ (error).message)
  }
}
