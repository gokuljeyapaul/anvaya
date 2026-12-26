import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect } from 'vitest'
import { temporaryFolders } from './temporary'

const SCRIPTS = fileURLToPath(new URL('../../scripts/integrate/ai/', import.meta.url))
const STAND_IN = fileURLToPath(new URL('ollama-stand-in.cjs', import.meta.url))
export const HOME = 'family/anvaya'
export const KEY = 'made-up-key-0123456789'
export const FACTORY_KEY = 'made-up-factory-key-0123456789'
const RUN = { GITHUB_RUN_ID: '77', GITHUB_SERVER_URL: 'https://github.test' }

export function git(folder: string, ...args: string[]) {
  const who = ['-c', 'user.name=x', '-c', 'user.email=x@example.com']
  return execFileSync('git', ['-C', folder, ...who, ...args], { encoding: 'utf8' }).trim()
}

/** What GitHub says about the branches, taken from the repository that is GitHub's side. */
function fromGit(folder: string, path: string): unknown {
  const [, begins] = /^\/git\/matching-refs\/(.+)$/.exec(path) ?? []
  if (begins) {
    const lines = git(folder, 'for-each-ref', '--format=%(refname) %(objectname)', `refs/heads/integrated/`)
    const all = lines === '' ? [] : lines.split('\n').map((line) => line.split(' '))
    return all.filter(([ref]) => ref?.startsWith(`refs/${begins}`)).map(([ref, sha]) => ({ ref, object: { sha } }))
  }
  const [, commit] = /^\/git\/commits\/([0-9a-f]{40})$/.exec(path) ?? []
  if (commit) {
    const [author, committer] = git(folder, 'show', '-s', '--format=%ae %ce', commit).split(' ')
    return { author: { email: author }, committer: { email: committer } }
  }
  const [, from = '', to = ''] = /^\/compare\/(\w+)\.\.\.(\w+)$/.exec(path) ?? []
  if (!from) return undefined
  const base = spawnSync('git', ['-C', folder, 'merge-base', from, to], { encoding: 'utf8' }).stdout.trim()
  const ahead = Number(git(folder, 'rev-list', '--count', `${from}..${to}`))
  return { merge_base_commit: { sha: base }, ahead_by: ahead }
}

/** GitHub's side is a repository on this disk, and ours is what GitHub's own checkout leaves. */
export function standInForAll() {
  const newFolder = temporaryFolders()
  const at = { pull: '', ours: '', work: '', says: '', head: '', main: '' }
  const github = {
    known: {} as Record<string, unknown>,
    asked: [] as { method: string; path: string; body: string }[],
    /** Something that happens just before it answers. */
    before: null as ((path: string) => unknown) | null,
  }
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (some) => (body += String(some)))
    request.on('end', () => {
      const { method = '', url = '' } = request
      const path = decodeURIComponent(url.replace(`/repos/${HOME}`, '').replace(/\?.*/, ''))
      github.asked.push({ method, path, body })
      github.before?.(path)
      const found = method === 'GET' ? (github.known[path] ?? fromGit(at.pull, path)) : {}
      response.writeHead(found === undefined ? 404 : 200, { 'content-type': 'application/json' })
      response.end(JSON.stringify(found ?? {}))
    })
  })
  beforeAll(() => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)))
  afterAll(() => {
    server.closeAllConnections()
    server.close()
  })

  async function write(path: string, text: string) {
    await mkdir(dirname(join(at.pull, path)), { recursive: true })
    await writeFile(join(at.pull, path), text)
  }
  async function commit(files: Record<string, string>, message = 'x') {
    for (const [path, text] of Object.entries(files)) await write(path, text)
    git(at.pull, 'add', '-A')
    git(at.pull, 'commit', '-qm', message)
    return git(at.pull, 'rev-parse', 'HEAD')
  }

  /** The pull request of an owner. */
  const pull = (more: object = {}) => ({
    ...{ number: 12, state: 'open', draft: true, base: { ref: 'main' }, labels: [{ name: 'integrate-it' }] },
    ...{ user: { login: 'arjun' }, head: { sha: at.head, ref: 'design', repo: { full_name: HOME } }, ...more },
  })

  async function begin(design: Record<string, string>, more: Record<string, string> = {}) {
    for (const name of ['pull', 'ours', 'work', 'says'] as const) at[name] = await newFolder()
    git(at.pull, 'init', '-q', '-b', 'main')
    await commit({ 'web/src/flows/index.ts': 'export const useAsk = () => null\n', ...more })
    git(at.pull, 'checkout', '-q', '-b', 'design')
    at.head = await commit(design)
    // Meanwhile main went on.
    git(at.pull, 'checkout', '-q', 'main')
    at.main = await commit({ 'web/src/flows/index.ts': 'export const useAsk = () => 1\n' })
    git(at.ours, 'init', '-q')
    git(at.ours, 'remote', 'add', 'origin', `file://${at.pull}`)
    git(at.ours, 'fetch', '-q', '--depth=1', 'origin', 'main')
    git(at.ours, 'checkout', '-q', '--detach', 'FETCH_HEAD')
    const owner = (login: string, permission: string) => ({ permission, user: { login, type: 'User' } })
    github.asked = []
    github.before = null
    github.known = {
      '/pulls/12': pull(),
      '/pulls': [],
      '/pulls/12/files': Object.keys(design).map((filename) => ({ filename })),
      '/issues/12/events': [{ event: 'labeled', label: { name: 'integrate-it' }, actor: { login: 'arjun' } }],
      '/issues/12/comments': [],
      '/activity': [{ after: at.head, actor: { login: 'arjun' } }],
      '/actions/runs/77': { created_at: new Date().toISOString() },
      // This run, where nobody was asked yet.
      '/actions/runs/77/jobs': { jobs: [] },
      '/actions/runs/55/jobs': { jobs: [{ name: 'film / play', conclusion: 'success' }] },
      '/actions/workflows/integrate-with-ai.yml/runs': { workflow_runs: [] },
      '/git/ref/heads/main': { object: { sha: at.main } },
      '/collaborators/arjun/permission': owner('arjun', 'admin'),
      '/collaborators/ravi/permission': owner('ravi', 'write'),
    }
  }

  async function run(script: string, env: Record<string, string> = {}) {
    const { port } = server.address() as AddressInfo
    const people = { actor: { login: 'arjun' }, triggering_actor: { login: 'arjun' } }
    const event = { workflow_run: { id: 55, head_sha: at.head, ...people, pull_requests: [{ number: 12 }] } }
    const [told, output] = [join(at.says, 'event.json'), join(at.says, 'output')]
    await writeFile(told, JSON.stringify(event))
    await writeFile(output, '')
    const child = spawn(process.execPath, ['--require', STAND_IN, join(SCRIPTS, `${script}.js`)], {
      env: {
        ...{ PATH: process.env.PATH, HOME: at.says, OLLAMA_SAYS: at.says, WORK: at.work },
        ...{ GITHUB_WORKSPACE: at.ours, GITHUB_EVENT_PATH: told, GITHUB_OUTPUT: output, ...RUN },
        ...{ GITHUB_API_URL: `http://127.0.0.1:${String(port)}`, GITHUB_REPOSITORY: HOME, GITHUB_TOKEN: 'token' },
        ...{ GITHUB_ACTOR: 'arjun', GITHUB_TRIGGERING_ACTOR: 'arjun', NUMBER: '12', HEAD: at.head },
        ...{ MAIN: at.main, DESIGN: 'grey', ROUND: '1', PLAYS: 'skipped skipped skipped', ...env },
      },
    })
    let said = ''
    child.stdout.on('data', (some) => (said += String(some)))
    child.stderr.on('data', (some) => (said += String(some)))
    const code = await new Promise<number | null>((resolve) => child.on('exit', resolve))
    for (const key of [KEY, FACTORY_KEY]) expect(said).not.toContain(key)
    return { code, said, outputs: await readFile(output, 'utf8') }
  }

  async function asks(...answers: string[]) {
    for (const [i, text] of answers.entries()) await writeFile(join(at.says, `answer-${String(i + 1)}`), text)
    return run('ask', { OLLAMA_API_KEY: KEY })
  }
  /** What was written at GitHub, and the branches a model's work is in. */
  const written = () => github.asked.filter(({ method }) => method !== 'GET')
  const branches = () =>
    git(at.pull, 'branch', '--list', 'integrated/*', '--format=%(refname:short)').split('\n').filter(Boolean)

  return { at, github, newFolder, begin, commit, pull, run, asks, written, branches }
}
