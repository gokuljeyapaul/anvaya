import { execFileSync } from 'node:child_process'
import { readChoice, whatPeopleSee } from './design.js'

/** What our own history says. Needs all of it, with the tags. @param {string[]} words */
const git = (...words) => execFileSync('git', words, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trimEnd()

/** Git's own name for a folder with nothing in it. */
const NOTHING = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

/** @param {string} text */
const linesOf = (text) => text.split('\n').filter((line) => line !== '')
/** @param {string | null} last */
const since = (last, commit = 'HEAD') => (last === null ? commit : `${last}..${commit}`)

export const allTags = () => linesOf(git('tag', '--list', 'v*'))
/** @param {string} tag */
export const commitOf = (tag) => git('rev-parse', `${tag}^{commit}`)
/** @param {string} path @param {string} [at] */
export const fileAt = (path, at = 'HEAD') => git('show', `${at}:${path}`)

/** @param {string} last @param {string[]} paths */
export const changedSince = (last, ...paths) => linesOf(git('diff', '--name-only', last, 'HEAD', '--', ...paths))

/** Whole days since anything changed there, or null. @param {string} path */
export function daysSince(path) {
  const [then, now] = [git('log', '-1', '--format=%ct', '--', path), git('log', '-1', '--format=%ct')]
  return then === '' ? null : Math.max(0, Math.floor((Number(now) - Number(then)) / 86_400))
}

/**
 * Everything that came to main, the newest first: a pull request, or what somebody put there without one.
 *
 * @param {string | null} last
 * @returns {{ number: number | null, commit: string, title: string, author: string, files: [string, string][] }[]}
 */
export function mergedSince(last) {
  const log = git('log', '--first-parent', '--format=%H%x1f%s%x1f%an%x1f%b%x1e', since(last))
  return log.split('\x1e').flatMap((one) => {
    const [commit = '', subject = '', author = '', body = ''] = one.trim().split('\x1f')
    if (commit === '') return []
    const [, merged] = /^Merge pull request #(\d+) from /.exec(subject) ?? []
    // Merged as one commit, GitHub puts the number at the end.
    const [, put] = /\(#(\d+)\)$/.exec(subject) ?? []
    const number = merged ?? put
    const title = (merged && body.trim().split('\n')[0]) || subject
    const wrote = (merged && authorOf(commit)) || author
    const files = filesBetween(before(commit), commit)
    return [{ number: number ? Number(number) : null, commit, title, author: wrote, files }]
  })
}

/** Who wrote it, not who merged it. @param {string} merge */
const authorOf = (merge) => linesOf(git('log', '-1', '--format=%an', `${merge}^2`))[0] ?? null

/** What main was before it. Nothing at all, for the very first. @param {string} commit */
const before = (commit) => git('log', '-1', '--format=%P', commit).split(' ')[0] || NOTHING

/** All that is different, however it came there. @param {string | null} last */
export const filesSince = (last) => filesBetween(last ?? NOTHING, 'HEAD')

/** @param {string} from @param {string} to @returns {[string, string][]} */
const filesBetween = (from, to) =>
  linesOf(git('diff', '--name-status', '--no-renames', from, to)).map((line) => {
    const [how = '', name = ''] = line.split('\t')
    return [how, name]
  })

/** The new steps of the database, with what each says about itself. @param {string | null} last */
export function migrationsSince(last) {
  const all = linesOf(git('ls-tree', '--name-only', 'HEAD', 'db/migrations/'))
  const before = last === null ? [] : linesOf(git('ls-tree', '--name-only', last, 'db/migrations/'))
  return all
    .filter((path) => path.endsWith('.sql') && !before.includes(path))
    .map((path) => ({ name: path.split('/').at(-1) ?? path, about: aboutOf(fileAt(path)) }))
}

/** @param {string} sql */
const aboutOf = (sql) => /^-- (?!gone on purpose:)(.*)/.exec(sql)?.[1] ?? 'It says nothing about itself.'

/** What has to be saved or was changed in api/wrangler.jsonc. @param {string | null} last */
export function settingsSince(last) {
  if (last === null) return ['Everything in docs/GOING_LIVE.md, if it is not saved yet']
  const [old, now] = [settingsAt(last), settingsAt('HEAD')]
  const names = [...new Set([...Object.keys(old.vars), ...Object.keys(now.vars)])]
  return [
    ...now.secrets.filter((name) => !old.secrets.includes(name)).map((name) => `New, and has to be saved: ${name}`),
    ...old.secrets.filter((name) => !now.secrets.includes(name)).map((name) => `No longer needed: ${name}`),
    ...names
      .filter((name) => old.vars[name] !== now.vars[name])
      .map((name) => `${name} was ${old.vars[name] ?? 'not there'} and is ${now.vars[name] ?? 'gone'}. Nothing to do`),
  ]
}

/** @param {string} at @returns {{ vars: Record<string, string>, secrets: string[] }} */
function settingsAt(at) {
  // Only whole lines are notes in that file, and only it has them, so this needs no library.
  const text = fileAt('api/wrangler.jsonc', at).replaceAll(/^\s*\/\/.*$/gm, '')
  const { vars, secrets } = JSON.parse(text.replaceAll(/,(\s*[}\]])/g, '$1'))
  return { vars, secrets: secrets.required }
}

/** What docs/FEATURES.md says doesn't work, or wasn't tried. */
export function knownLimits() {
  return linesOf(fileAt('docs/FEATURES.md')).flatMap((line) => {
    const [, what = '', state = '', why = ''] = line.split('|').map((one) => one.trim())
    if (!['Not built', 'Not tried', 'Partly'].includes(state)) return []
    return [`${what}: ${state.toLowerCase()}. ${why.replaceAll(/\[([^\]]*)\]\([^)]*\)/g, '$1')}`.trim()]
  })
}

/** What people saw with the last release, or null when nobody knows. @param {string | null} last */
export function designBefore(last) {
  try {
    return last === null ? null : whatPeopleSee(readChoice(fileAt('online.json', last)))
  } catch {
    // It is from before there was a choice.
    return null
  }
}
