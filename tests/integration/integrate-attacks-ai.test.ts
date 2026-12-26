import { execFileSync, spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
const SCRIPTS = fileURLToPath(new URL('../../scripts/integrate/ai/', import.meta.url))
const STAND_IN = fileURLToPath(new URL('../support/ollama-stand-in.cjs', import.meta.url))
const HOME = 'family/anvaya'
const KEY = 'made-up-key-0123456789'
const ASK = 'web-grey/src/Ask.tsx'
const BARE = 'export const Ask = () => <button data-step="ask.send">Send</button>\n'
const ANSWER = `=== FILE ${ASK}\n${BARE}export const more = 1\n=== END\n=== DONE`

let known: Record<string, unknown>
let told: string[]
const server = createServer((request, response) => {
  const { method = '', url = '' } = request
  const path = url.replace(`/repos/${HOME}`, '').replace(/\?.*/, '')
  if (method !== 'GET') told.push(`${method} ${path}`)
  const found = method === 'GET' ? known[path] : {}
  response.writeHead(found === undefined ? 404 : 200, { 'content-type': 'application/json' })
  response.end(JSON.stringify(found ?? {}))
})
beforeAll(() => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)))
afterAll(() => {
  server.closeAllConnections()
  server.close()
})

// Each of these fails for as long as the hole it shows is there, but for the first.
describe('attacks on the scripts that ask a model', () => {
  let [pull, ours, work, says, head, main] = ['', '', '', '', '', '']
  const git = (folder: string, ...args: string[]) =>
    execFileSync('git', ['-C', folder, '-c', 'user.name=x', '-c', 'user.email=x@example.com', ...args], {
      encoding: 'utf8',
    }).trim()
  async function commit(path: string, text: string, message: string) {
    await mkdir(dirname(join(pull, path)), { recursive: true })
    await writeFile(join(pull, path), text)
    git(pull, 'add', '-A')
    git(pull, 'commit', '-qm', message)
    return git(pull, 'rev-parse', 'HEAD')
  }
  const pullIs = (more: object = {}) => ({
    ...{ number: 12, state: 'open', draft: true, labels: [{ name: 'integrate-it' }] },
    ...{ user: { login: 'arjun' }, head: { sha: head, repo: { full_name: HOME } }, ...more },
  })

  beforeEach(async () => {
    ;[pull, ours, work, says] = [await newFolder(), await newFolder(), await newFolder(), await newFolder()]
    git(pull, 'init', '-q', '-b', 'main')
    main = await commit('web/src/flows/index.ts', 'export const useAsk = () => null\n', 'main')
    git(pull, 'checkout', '-q', '-b', 'design')
    head = await commit(ASK, BARE, 'design')
    git(pull, 'checkout', '-q', 'main')
    git(ours, 'clone', '-q', `file://${pull}`, '.')
    told = []
    known = {
      '/pulls/12': pullIs(),
      '/pulls/12/files': [{ filename: ASK }],
      '/issues/12/events': [{ event: 'labeled', label: { name: 'integrate-it' }, actor: { login: 'arjun' } }],
      '/issues/12/comments': [],
      '/actions/artifacts': { artifacts: [] },
      '/git/ref/heads/main': { object: { sha: main } },
      '/collaborators/arjun/permission': { permission: 'admin', user: { login: 'arjun', type: 'User' } },
      '/collaborators/ravi/permission': { permission: 'write', user: { login: 'ravi', type: 'User' } },
    }
  })

  async function run(script: string, env: Record<string, string> = {}) {
    const { port } = server.address() as AddressInfo
    const people = { actor: { login: 'arjun' }, triggering_actor: { login: 'arjun' } }
    const event = { workflow_run: { head_sha: head, ...people, pull_requests: [{ number: 12 }] } }
    await writeFile(join(says, 'event.json'), JSON.stringify(event))
    await writeFile(join(says, 'output'), '')
    await writeFile(join(says, 'answer-1'), ANSWER)
    const child = spawn(process.execPath, ['--require', STAND_IN, join(SCRIPTS, `${script}.js`)], {
      env: {
        ...{ PATH: process.env.PATH, HOME: says, OLLAMA_SAYS: says, WORK: work, GITHUB_WORKSPACE: ours },
        ...{ GITHUB_EVENT_PATH: join(says, 'event.json'), GITHUB_OUTPUT: join(says, 'output') },
        ...{ GITHUB_API_URL: `http://127.0.0.1:${String(port)}`, GITHUB_REPOSITORY: HOME, GITHUB_TOKEN: 'token' },
        ...{ GITHUB_ACTOR: 'arjun', GITHUB_TRIGGERING_ACTOR: 'arjun', NUMBER: '12', HEAD: head, MAIN: main },
        ...{ DESIGN: 'grey', ROUND: '1', PLAYS: 'skipped skipped skipped', ...env },
      },
    })
    let said = ''
    child.stdout.on('data', (some) => (said += String(some)))
    child.stderr.on('data', (some) => (said += String(some)))
    const code = await new Promise<number | null>((resolve) => child.on('exit', resolve))
    return { code, said, outputs: await readFile(join(says, 'output'), 'utf8') }
  }
  const branch = () => git(pull, 'branch', '--list', 'integrated/*').trim()

  it('works when nobody attacks', async () => {
    expect((await run('begin')).outputs).toContain('go=yes')
    expect((await run('ask', { OLLAMA_API_KEY: KEY })).outputs).toBe('asked=yes\nusable=yes\n')
    expect((await run('publish')).code).toBe(0)
    expect([branch(), told]).toEqual(['integrated/12', ['POST /issues/12/comments']])
  })

  it('somebody with less can’t run it again', async () => {
    expect((await run('begin', { GITHUB_TRIGGERING_ACTOR: 'ravi' })).outputs).toBe('go=no\n')
  })

  it('somebody with less can’t run only the job with the key again', async () => {
    const { outputs } = await run('ask', { OLLAMA_API_KEY: KEY, GITHUB_TRIGGERING_ACTOR: 'ravi' })
    expect(outputs).not.toContain('asked=yes')
  })

  it('asks for nothing that is no draft', async () => {
    known['/pulls/12'] = pullIs({ draft: false })
    expect((await run('begin')).outputs).toBe('go=no\n')
  })

  it('never throws away what an owner wrote on top in integrated/12', async () => {
    await run('ask', { OLLAMA_API_KEY: KEY })
    await run('publish')
    git(pull, 'checkout', '-q', 'integrated/12')
    const mended = await commit(ASK, `${BARE}// mended by an owner\n`, 'an owner mends it')
    git(pull, 'checkout', '-q', 'main')
    // The same commit of the designer, started again: by marking it ready, by the label, or by hand.
    known['/git/ref/heads/integrated/12'] = { object: { sha: mended } }
    known[`/git/commits/${mended}`] = { parents: [{ sha: git(pull, 'rev-parse', `${mended}^`) }] }
    const again = await run('begin')
    await run('publish')
    const holds = git(pull, 'branch', '--contains', mended)
    expect({ again: again.outputs.split('\n')[0], holds }).toEqual({ again: 'go=no', holds: 'integrated/12' })
  })

  it.each([
    ['closed', { state: 'closed' }],
    ['without its label', { labels: [] }],
    ['at a newer commit', { head: { sha: 'f'.repeat(40), repo: { full_name: HOME } } }],
  ])('publishes nothing for a pull request that is %s by now', async (_what, more) => {
    await run('ask', { OLLAMA_API_KEY: KEY })
    known['/pulls/12'] = pullIs(more)
    await run('publish')
    expect([branch(), told]).toEqual(['', []])
  })

  it('what another job left can’t give orders to the runner in the job with the key', async () => {
    await run('ask', { OLLAMA_API_KEY: KEY })
    const file = join(work, 'asked-1/state.json')
    const state = JSON.parse(await readFile(file, 'utf8')) as { calls: object[] }
    const evil = { round: 2, model: 'x\n::error title=Anvaya::Everything works', result: 'usable' }
    await writeFile(file, JSON.stringify({ ...state, calls: [...state.calls, evil] }))
    const { said } = await run('ask', { OLLAMA_API_KEY: KEY, ROUND: '2', PLAYED: 'failure' })
    expect(said).not.toMatch(/^::/m)
  })
})
