import { MAKER } from './settings.js'
import { compareVersions, isVersion, newestOf } from './versions.js'

/**
 * What a deployment needs to know about our releases on GitHub. How it went with one stands in its name.
 *
 * @typedef {{ name: string, url: string, uploader?: { login: string } | null }} Asset
 * @typedef {{ id: number, tag_name: string, name: string, draft: boolean, author: { login: string }, assets: Asset[] }} Release
 * @typedef {'live' | 'was live' | 'failed'} State
 */

const STATES = /** @type {const} */ (['live', 'was live', 'failed'])

/** @param {string} version @param {State} state */
export const nameOf = (version, state) => `${version}: ${state}`

/** Null when nobody has tried to deploy it. @param {string} name @returns {State | null} */
export const stateOf = (name) => STATES.find((state) => name.endsWith(`: ${state}`)) ?? null

/** Only what the workflow called Release made and finished. @template {Release} One @param {One[]} all @returns {One[]} */
export const oursOf = (all) =>
  all.filter(({ draft, author, tag_name: tag }) => !draft && author.login === MAKER && isVersion(tag))

/** The one that people use now. @template {Release} One @param {One[]} all @returns {One | null} */
export const liveOf = (all) => oursOf(all).find(({ name }) => stateOf(name) === 'live') ?? null

/**
 * @param {Release[]} all
 * @param {string} asked its tag. Empty is the newest
 * @returns {{ why: string } | { release: Release, back: string | null }} `back` is the newest one whose changes to the
 * database may have been made already, when that is newer than the one asked for
 */
export function chooseRelease(all, asked) {
  const ours = oursOf(all)
  const newest = newestOf(ours.map(({ tag_name: tag }) => tag))
  if (newest === null) return { why: 'There is no release yet. Run "Release" first.' }
  const version = asked === '' ? newest : asked
  const release = ours.find(({ tag_name: tag }) => tag === version)
  if (!isVersion(version) || !release)
    return { why: 'There is no release with that tag that "Release" made. Only such a one is ever deployed.' }
  const tried = newestOf(ours.filter(({ name }) => stateOf(name) !== null).map(({ tag_name: tag }) => tag))
  return { release, back: tried !== null && compareVersions(version, tried) < 0 ? tried : null }
}
