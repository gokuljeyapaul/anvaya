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
  /** Runs that aren't what their release says: the run of a release is well when nothing else is said here. */
  runs: Record<string, unknown>
  /** How main stands to the commit of a release. */
  compared: string
  /** What the live address answers. Null is nothing at all, and a list is one after the other. */
  health: unknown
  /** It takes no pictures and films. */
  refusesFilms: boolean
  /** It takes no file at all beside a release. */
  refusesFiles: boolean
  /** Everything that was changed, in order. */
  changes: Change[]
}
const NOTHING: OnGitHub = {
  releases: [],
  issues: [],
  pulls: {},
  tags: {},
  runs: {},
  compared: 'ahead',
  health: null,
  refusesFilms: false,
  refusesFiles: false,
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
  const last = version === 'v0.1.0' ? null : 'v0.1.0'
  const content = { version, commit, last, run: id, score: 61, live: '' }
  const api = `https://api.github.com/repos/nishthara/anvaya/releases`
  const record = { id, name: 'release.json', url: `${api}/assets/${String(id)}`, uploader: BOT, content }
  // How it went is in a file. The title only shows it.
  const [, state] = /: (live|was live|failed)/.exec(String(more.name)) ?? []
  const file = { ...record, id: id + 5000, name: `state-1-1-${state?.replace(' ', '-') ?? ''}.json` }
  const assets = state ? [record, file] : [record]
  return {
    ...{ id, tag_name: version, name: version, body: 'What is in it', draft: false, prerelease: true, author: BOT },
    ...{ assets, upload_url: `https://uploads.github.com/repos/nishthara/anvaya/releases/${String(id)}/assets{?name}` },
    html_url: `https://github.com/nishthara/anvaya/releases/tag/${version}`,
    ...more,
  }
}
export const issueOf = (version: string) => ({ number: 40, title: `Release ${version}`, user: BOT })
