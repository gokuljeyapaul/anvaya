import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

const MB_64 = 64 * 1024 * 1024
/** Who writes our commits. Nobody else has this address, so whatever has another is somebody's own work. */
export const US = { NAME: 'Anvaya integration', EMAIL: 'integration@anvaya.invalid' }

/**
 * A pull request as Git keeps it. Nothing of it is ever put on the disk or run, so a link in it leads nowhere.
 * @param {string} folder
 */
export function openRepository(folder) {
  const git = (
    /** @type {string[]} */ args,
    /** @type {{ input?: string, env?: Record<string, string> }} */ more = {},
  ) =>
    execFileSync('git', ['-C', folder, ...args], {
      stdio: ['pipe', 'pipe', 'ignore'],
      encoding: 'utf8',
      maxBuffer: MB_64,
      input: more.input ?? '',
      env: { ...process.env, ...more.env },
    })

  return {
    /** Gets these commits from GitHub, with their history. @param {string[]} commits */
    fetch(...commits) {
      // Two commits can only be put together with what they have in common.
      const isShort = git(['rev-parse', '--is-shallow-repository']).trim() === 'true'
      git(['fetch', '--quiet', '--no-tags', ...(isShort ? ['--unshallow'] : []), 'origin', ...commits])
    },

    /**
     * The files of two commits together, as the player will have them. Nothing is put on the disk for it.
     * @type {(one: string, other: string) => string | null}
     */
    together(one, other) {
      try {
        return git(['merge-tree', '--write-tree', '--no-messages', one, other]).trim()
      } catch {
        return null
      }
    },

    /** What `git apply` takes. @type {(from: string, to: string, folders?: string[]) => string} */
    patch: (from, to, folders = []) =>
      git(['diff', '--no-ext-diff', '--no-textconv', '--full-index', '--binary', from, to, '--', ...folders]),

    /**
     * Only when the branch still ends in `was`, or isn't there when that is empty. So nobody's work is ever taken away.
     * The token is in nobody's list of programs, and is not kept.
     * @type {(sha: string, branch: { name: string, was: string }, token: string) => void}
     */
    push(sha, { name, was }, token) {
      const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
      const env = {
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
        GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
      }
      const ref = `refs/heads/${name}`
      git(['push', '--quiet', `--force-with-lease=${ref}:${was}`, 'origin', `${sha}:${ref}`], { env })
    },

    /** @type {(sha: string, folders: string[]) => { path: string, isFile: boolean, bytes: number }[]} */
    list(sha, folders) {
      return git(['ls-tree', '-r', '-z', '--long', '--full-tree', sha, '--', ...folders])
        .split('\0')
        .filter((line) => line !== '')
        .map((line) => {
          const [about = '', path = ''] = line.split('\t')
          const [mode, , , bytes] = about.split(/\s+/)
          return { path, isFile: mode === '100644' || mode === '100755', bytes: Number(bytes) || 0 }
        })
    },

    /** @type {(sha: string, path: string) => string} */
    read: (sha, path) => git(['cat-file', 'blob', `${sha}:${path}`]),

    /** The same files with these changes. @type {(from: string, changes: Record<string, string>) => string} */
    change(from, changes) {
      const room = mkdtempSync(join(tmpdir(), 'anvaya-'))
      try {
        const env = { GIT_INDEX_FILE: join(room, 'index') }
        git(['read-tree', from], { env })
        for (const [path, text] of Object.entries(changes)) {
          const blob = git(['hash-object', '-w', '--no-filters', '--stdin'], { input: text }).trim()
          git(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], { env })
        }
        return git(['write-tree'], { env }).trim()
      } finally {
        rmSync(room, { recursive: true, force: true })
      }
    },

    /** One commit on top of another. It belongs to no branch yet. @type {(files: string, parent: string, message: string) => string} */
    commit(files, parent, message) {
      const env = {
        ...{ GIT_AUTHOR_NAME: US.NAME, GIT_AUTHOR_EMAIL: US.EMAIL },
        ...{ GIT_COMMITTER_NAME: US.NAME, GIT_COMMITTER_EMAIL: US.EMAIL },
      }
      return git(['commit-tree', files, '-p', parent], { input: message, env }).trim()
    },
  }
}
