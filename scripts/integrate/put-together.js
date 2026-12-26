import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'

/**
 * What a design has to itself. Not the folders of `web/` that every design stands on, as `flows` and `api` do: with old
 * ones, a design could be broken for a reason that isn't its own.
 */
const DESIGN =
  /^web(?:-grey|-lamp)?\/(?:index\.html$|public\/|src\/(?!(?:api|changes|flows|helper|listening|recording)\/))/
/** Words, and what is left out when code is looked through or made pretty. Nothing here is ever run. */
const HARMLESS = /^(?:\.(?:editorconfig|gitignore|prettierignore)|docs\/[\w./-]+\.(?:md|png|jpe?g|svg))$/
const USUAL = /^[\w./-]{1,150}$/
const FILES = ['100644', '100755']
const MOST = 200

/** Whether a design may have its own version of this file. @param {string} path */
export const isTheirs = (path) => USUAL.test(path) && !path.includes('..') && (DESIGN.test(path) || HARMLESS.test(path))

/** @param {string} folder @param {string[]} given */
function git(folder, ...given) {
  const { status, stdout } = spawnSync('git', given, { cwd: folder, encoding: 'utf8', maxBuffer: 50_000_000 })
  return { isDone: status === 0, said: stdout }
}

/** What both have changed, with the kind of file that the pull request has there, or none when it took it away. @param {string} said */
function clashesIn(said) {
  /** @type {Map<string, string | undefined>} */
  const all = new Map()
  for (const line of said.split('\0').filter(Boolean)) {
    const [, mode, stage, path = ''] = /^(\d+) \w+ (\d)\t(.*)$/s.exec(line) ?? []
    all.set(path, stage === '3' ? mode : all.get(path))
  }
  return [...all]
}

/**
 * Puts a commit on top of what is there. Where both change a file that only a design has, the commit's version of that
 * whole file counts, because half of each would be nobody's design. Anything else that clashes stays for a person.
 *
 * @param {string} commit
 * @param {string} folder
 * @returns {string[] | null} the files that were taken as they are in the commit, or null when it can't be done
 */
export function putTogether(commit, folder) {
  if (!/^[0-9a-f]{40}$/.test(commit)) return null
  const merges = (/** @type {string[]} */ ...how) => git(folder, 'merge', '--quiet', '--no-edit', ...how, commit).isDone
  if (merges()) return []
  // Git follows what was moved, so a clash in the backend could have the name of a file in the design.
  // This way it doesn’t. The usual one can’t be told so in each version of Git.
  if (!git(folder, 'merge', '--abort').isDone) return null
  if (merges('--strategy=resolve')) return []
  const clashes = clashesIn(git(folder, 'ls-files', '--unmerged', '-z').said)
  const isFine = ([path, mode = '100644'] = ['']) => isTheirs(path) && FILES.includes(mode)
  if (clashes.length === 0 || clashes.length > MOST || !clashes.every((one) => isFine(one))) return null
  for (const [path, mode] of clashes) {
    const steps = mode
      ? [
          ['checkout', '--quiet', '--theirs', '--', path],
          ['add', '--', path],
        ]
      : [['rm', '--quiet', '--', path]]
    if (!steps.every((step) => git(folder, ...step).isDone)) return null
  }
  return git(folder, 'commit', '--quiet', '--no-edit', '--no-verify').isDone ? clashes.map(([path]) => path) : null
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  const { COMMIT = '', RUNNER_TEMP = '', GITHUB_ENV = '' } = process.env
  const taken = putTogether(COMMIT, process.cwd())
  if (taken === null) {
    mkdirSync(join(RUNNER_TEMP, 'film'))
    writeFileSync(join(RUNNER_TEMP, 'film/result.json'), '{ "version": 1, "designs": [], "conflict": true }\n')
    process.exitCode = 1
  } else if (taken.length > 0) {
    appendFileSync(GITHUB_ENV, `TAKEN=${taken.join(' ')}\n`)
    process.stdout.write(`As in the pull request: ${taken.join(', ')}\n`)
  }
}
