import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const STAND_IN = fileURLToPath(new URL('github-stand-in.cjs', import.meta.url))
const BOT = { login: 'github-actions[bot]' }

interface Change {
  method: string
  path: string
  sent: Record<string, unknown>
}
/** What the stand-in for GitHub knows. */
export interface OnGitHub {
  releases: Record<string, unknown>[]
  issues: Record<string, unknown>[]
  pulls: Record<string, unknown>
  tags: Record<string, string>
  /** How main stands to the commit of a release. */
  compared: string
  /** What the live address answers. Null is nothing at all. */
  health: unknown
  /** It takes no pictures and films. */
  refusesFilms: boolean
  /** Everything that was changed, in order. */
  changes: Change[]
}
const NOTHING: OnGitHub = {
  releases: [],
  issues: [],
  pulls: {},
  tags: {},
  compared: 'ahead',
  health: null,
  refusesFilms: false,
  changes: [],
}

/** Scripts started with this `env` talk to a made-up GitHub, kept in the folder. */
export function standInGitHub(folder: string) {
  const file = join(folder, 'github.json')
  return {
    env: {
      NODE_OPTIONS: `--require=${STAND_IN}`,
      GITHUB_STATE: file,
      GITHUB_API_URL: 'https://api.github.com',
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'nishthara/anvaya',
      GITHUB_RUN_ID: '123',
      GITHUB_RUN_ATTEMPT: '1',
      GITHUB_ACTOR: 'arjun',
      RUNNER_TEMP: folder,
    },
    begin: (known: Partial<OnGitHub>) => writeFile(file, JSON.stringify({ ...NOTHING, ...known })),
    known: async () => JSON.parse(await readFile(file, 'utf8')) as OnGitHub,
  }
}

let id = 0
/** One that the workflow called Release made. */
export function releaseOf(version: string, commit: string, more: Record<string, unknown> = {}) {
  id += 1
  const content = { version, commit, score: 61, live: '' }
  const url = `https://api.github.com/repos/nishthara/anvaya/releases/assets/${String(id)}`
  return {
    ...{ id, tag_name: version, name: version, body: 'What is in it', draft: false, prerelease: true, author: BOT },
    assets: [{ id, name: 'release.json', url, uploader: BOT, content }],
    ...more,
  }
}
export const issueOf = (version: string) => ({ number: 40, title: `Release ${version}`, user: BOT })
