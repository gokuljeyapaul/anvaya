import { all, ask, must, print, readAsset, setting, stop, summarise, tell } from './github.js'
import { chooseRelease } from './releases.js'
import { MAKER, RECORD } from './settings.js'

/** Which release is deployed. Only one that Release made, whose tag is still where it was. Never a branch. */
const chosen = chooseRelease(await all('/releases'), setting('RELEASE').trim())
if ('why' in chosen) stop(chosen.why)
const { release, back } = chosen
const version = release.tag_name

const asset = release.assets.find(({ name, uploader }) => name === RECORD && uploader?.login === MAKER)
const record = asset ? await readAsset(asset) : null
if (record?.version !== version || !/^[0-9a-f]{40}$/.test(record.commit))
  stop(`${version} doesn’t say which commit it was made from, so it can’t be trusted.`)

const { status, body: tag } = await ask('GET', `/git/ref/tags/${version}`)
if (status !== 200 || tag.object.type !== 'commit' || tag.object.sha !== record.commit)
  stop(`The tag ${version} isn’t where Release put it. Somebody moved it, so nothing is deployed. Make a new release.`)
const { status: onMain } = await must('GET', `/compare/${record.commit}...main`)
if (!['ahead', 'identical'].includes(onMain)) stop(`${version} isn’t on main, so nothing is deployed.`)

print(`${version}, ${record.score} of 100${back ? `, going back from ${back}` : ''}`)
summarise(
  `# Deploying ${version}\n\nHow sure we were: **${record.score} of 100**.${back ? ` This goes back from ${back}.` : ''}\n\n${release.body}`,
)
tell({ version, commit: record.commit, back: back ?? '', live: record.live === 'went well' ? 'went well' : '' })
