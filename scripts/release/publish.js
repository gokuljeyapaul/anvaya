import { Buffer } from 'node:buffer'
import { gunzipSync } from 'node:zlib'
import { filmFiles, withoutFilm } from './film-files.js'
import { ask, attach, must, print, setting, stop, summarise } from './github.js'
import { OWNERS, RECORD } from './settings.js'
import { isVersion } from './versions.js'

/**
 * Makes the tag and the release, and tells the owners. It knows no key, and runs nothing that somebody merged but this.
 * The tag comes first: when it is stopped after that, the number is used up, and the next run takes the next one.
 */
const [version, commit, score] = [setting('VERSION'), setting('COMMIT'), setting('SCORE')]
const note = gunzipSync(Buffer.from(setting('NOTE'), 'base64')).toString()
const repository = `${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}`
if (!isVersion(version)) stop('That is no version.')

const { status } = await ask('POST', '/git/refs', { ref: `refs/tags/${version}`, sha: commit })
if (status === 422)
  stop(`The tag ${version} is there already, and is never moved. Run "Release" again for the next one.`)
if (status !== 201) stop(`GitHub answered ${status} to a new tag. Nothing was released.`)

const release = await must('POST', '/releases', {
  tag_name: version,
  name: version,
  // Until the film is there, nothing may lead to it.
  body: withoutFilm(note),
  draft: true,
  prerelease: true,
})
const record = {
  ...{ version, commit, score: Number(score), live: setting('LIVE') === 'success' ? 'went well' : '' },
  // Deploy asks for both: what is live may be another one by then, and only the workflow Release makes releases.
  ...{ last: setting('LAST') || null, run: Number(setting('GITHUB_RUN_ID')) },
}
await attach(release, RECORD, JSON.stringify(record))
const { html_url: address } = await must('PATCH', `/releases/${release.id}`, { draft: false, make_latest: 'false' })

// An issue, because GitHub's documentation promises that whoever is named there is told, and doesn't for a release.
const { html_url: issue } = await must('POST', '/issues', {
  title: `Release ${version}`,
  body: [
    `${OWNERS.map((one) => `@${one}`).join(' and ')}: ${version} is ready. How sure we are: **${score} of 100**.`,
    `[What is in it, and how it was checked](${address})`,
    `**Nothing is live yet.** To put it online, open [Deploy](${repository}/actions/workflows/deploy.yml), press **Run workflow**, and give it \`${version}\`. How that went will be told here.`,
  ].join('\n\n'),
})
print(`${version} is released, and not deployed.`)
summarise(`**[${version}](${address}) is released, and not deployed.** The owners are told [here](${issue}).`)

// Last of all, because it can take long, and the owners shouldn't wait for it.
if (note !== withoutFilm(note) && (await keepsFilm())) await must('PATCH', `/releases/${release.id}`, { body: note })

/** The film belongs to this release, and goes with it. Without it the release is still a good one. */
async function keepsFilm() {
  const files = filmFiles(setting('FILM'))
  try {
    for (const { name, type, bytes } of files) await attach(release, name, bytes, type)
    // Its links were written for what the job before saw. When that is gone by now, they lead nowhere.
    return files.length > 0 || !note.includes('/releases/download/')
  } catch (error) {
    print(`The film couldn’t be kept: ${error instanceof Error ? error.message : 'nobody knows why'}`)
    return false
  }
}
