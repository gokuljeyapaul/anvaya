import { MAKER } from './settings.js'
import { compareVersions, isVersion, newestOf } from './versions.js'

/**
 * What a deployment needs to know about our releases on GitHub. How it went with one is in files beside
 * it, one for each time, and the last one counts. Its title only shows that, and a person may change it.
 *
 * @typedef {{ name: string, url: string, uploader?: { login: string } | null }} Asset
 * @typedef {{ id: number, tag_name: string, name: string, draft: boolean, author: { login: string }, assets: Asset[], html_url?: string }} Release
 * @typedef {'live' | 'was live' | 'failed'} State
 */

const FILE = /^state-(\d+)-(\d+)-(live|was-live|failed)\.json$/

/** @param {string} version @param {State} state */
export const nameOf = (version, state) => `${version}: ${state}`

/** @param {number} run of Deploy @param {number} attempt @param {State} state */
export const stateFile = (run, attempt, state) => `state-${run}-${attempt}-${state.replace(' ', '-')}.json`

/** Null when nobody has tried to deploy it. @param {Pick<Release, 'assets'>} release @returns {State | null} */
export function stateOf({ assets }) {
  const [last] = assets
    .filter(({ uploader }) => uploader?.login === MAKER)
    .flatMap(({ name }) => {
      const [, run, attempt, state = ''] = FILE.exec(name) ?? []
      return run === undefined ? [] : [{ run: Number(run), attempt: Number(attempt), state }]
    })
    .toSorted((a, b) => b.run - a.run || b.attempt - a.attempt)
  return last ? /** @type {State} */ (last.state.replace('-', ' ')) : null
}

/** Only what the workflow called Release made and finished. @template {Release} One @param {One[]} all @returns {One[]} */
export const oursOf = (all) =>
  all.filter(({ draft, author, tag_name: tag }) => !draft && author.login === MAKER && isVersion(tag))

/** The one that people use now, as far as it was written down. @template {Release} One @param {One[]} all @returns {One | null} */
export const liveOf = (all) => oursOf(all).find((one) => stateOf(one) === 'live') ?? null

/**
 * @param {Release[]} all
 * @param {string} asked its tag. Empty is the newest
 * @param {string | null} [live] what answers now, whatever was written down
 * @returns {{ why: string } | { release: Release, back: string | null }} `back` is the newest one whose changes to the
 * database may have been made already, when that is newer than the one asked for
 */
export function chooseRelease(all, asked, live = null) {
  const ours = oursOf(all)
  const newest = newestOf(ours.map(({ tag_name: tag }) => tag))
  if (newest === null) return { why: 'There is no release yet. Run "Release" first.' }
  const version = asked === '' ? newest : asked
  const release = ours.find(({ tag_name: tag }) => tag === version)
  if (!isVersion(version) || !release)
    return { why: 'There is no release with that tag that "Release" made. Only such a one is ever deployed.' }
  const tried = newestOf(
    ours.filter((one) => stateOf(one) !== null || one.tag_name === live).map(({ tag_name: tag }) => tag),
  )
  return { release, back: tried !== null && compareVersions(version, tried) < 0 ? tried : null }
}
