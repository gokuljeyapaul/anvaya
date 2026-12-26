import { ask, readAsset } from './github.js'
import { MAKER, RECORD } from './settings.js'

const WORKFLOW = '.github/workflows/release.yml'

/**
 * What a release holds about itself, when its tag is still where it was. Otherwise why it can't be trusted.
 *
 * @param {import('./releases.js').Release} release
 * @returns {Promise<{ why: string } | { record: { version: string, commit: string, last: string | null, run: number, score: number, live: string } }>}
 */
export async function recordOf({ tag_name: version, assets }) {
  const asset = assets.find(({ name, uploader }) => name === RECORD && uploader?.login === MAKER)
  const record = asset ? await readAsset(asset) : null
  if (record?.version !== version || !/^[0-9a-f]{40}$/.test(record.commit))
    return { why: `${version} doesn’t say which commit it was made from, so it can’t be trusted.` }
  const { status, body: tag } = await ask('GET', `/git/ref/tags/${version}`)
  if (status !== 200 || tag.object.type !== 'commit' || tag.object.sha !== record.commit)
    return {
      why: `The tag ${version} isn’t where Release put it. Somebody moved it. Put it back to ${record.commit}, and run this again.`,
    }
  return { record }
}

/** Whether a run of the workflow Release was about this commit of main. @param {{ run: number, commit: string }} record */
export async function isFromRelease({ run, commit }) {
  const { status, body } = await ask('GET', `/actions/runs/${Number(run)}`)
  return (
    status === 200 &&
    // GitHub may add the branch to it, as in release.yml@main.
    String(body.path).split('@')[0] === WORKFLOW &&
    body.event === 'workflow_dispatch' &&
    body.head_branch === 'main' &&
    body.head_sha === commit
  )
}
