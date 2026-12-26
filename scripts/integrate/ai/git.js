import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

const MB_64 = 64 * 1024 * 1024
const US = { NAME: 'Anvaya integration', EMAIL: 'integration@anvaya.invalid' }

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
      encoding: 'utf8',
      maxBuffer: MB_64,
      input: more.input ?? '',
      env: { ...process.env, ...more.env },
    })

  return {
    /** Gets one commit from GitHub, without its history. @param {string} sha */
    fetch: (sha) => void git(['fetch', '--quiet', '--no-tags', '--depth=1', 'origin', sha]),

    /** What `git apply` takes. @type {(from: string, to: string) => string} */
    patch: (from, to) => git(['diff', '--no-ext-diff', '--no-textconv', '--full-index', '--binary', from, to]),

    /** The token is in nobody's list of programs, and is not kept. @type {(sha: string, branch: string, token: string) => void} */
    push(sha, branch, token) {
      const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
      const env = {
        GIT_CONFIG_COUNT: '1',
        GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
        GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
      }
      git(['push', '--quiet', '--force', 'origin', `${sha}:refs/heads/${branch}`], { env })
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

    /**
     * One commit on top of `parent`. It doesn't belong to any branch yet.
     * @param {{ parent: string, changes: Record<string, string>, message: string }} work
     */
    commit({ parent, changes, message }) {
      const room = mkdtempSync(join(tmpdir(), 'anvaya-'))
      try {
        const env = {
          GIT_INDEX_FILE: join(room, 'index'),
          ...{ GIT_AUTHOR_NAME: US.NAME, GIT_AUTHOR_EMAIL: US.EMAIL },
          ...{ GIT_COMMITTER_NAME: US.NAME, GIT_COMMITTER_EMAIL: US.EMAIL },
        }
        git(['read-tree', parent], { env })
        for (const [path, text] of Object.entries(changes)) {
          const blob = git(['hash-object', '-w', '--no-filters', '--stdin'], { input: text }).trim()
          git(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], { env })
        }
        const tree = git(['write-tree'], { env }).trim()
        return git(['commit-tree', tree, '-p', parent], { input: message, env }).trim()
      } finally {
        rmSync(room, { recursive: true, force: true })
      }
    },
  }
}
