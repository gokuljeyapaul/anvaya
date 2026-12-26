import { createServer } from 'node:http'
import type { IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll } from 'vitest'

export const REPOSITORY = 'family/anvaya'
const BOT = { login: 'github-actions[bot]', type: 'Bot' }

interface Written {
  number: number
  id: number
  body: string
  state: string
  title?: string
  labels?: string[]
  created_at?: string
  user: { login: string; type: string }
}
/** What the stand-in for GitHub knows. */
export interface Known {
  /** Which files each commit has, by the commit. */
  trees: Record<string, Record<string, string>>
  refs: Record<string, string>
  /** The branches that open pull requests come from. */
  openFrom: string[]
  commits: { sha: string; message: string; parents: string[] }[]
  checks: { name: string; conclusion: string | null; html_url: string }[]
  roles: Record<string, string>
  files: string[]
  /** Who brought which commit last. */
  pushes: { after: string; actor: { login: string } | null }[]
  /** The rest of what it says about the pull request. */
  pull: object
  isDraft: boolean
  /** What it says when it is asked to make it a draft. */
  drafts: 'yes' | 'refuses' | 'only says so'
  comments: Written[]
  issues: Written[]
  /** Issues that somebody else opens right after ours. */
  meanwhile: Written[]
  assets: { id: number; name: string; type: string; bytes: number }[] | null
  fails: RegExp | null
}
export interface Asked {
  method: string
  path: string
  body: Record<string, unknown>
}

export const byUs = (number: number, body: string, more: Partial<Written> = {}): Written => ({
  number,
  id: number,
  body,
  state: 'open',
  user: BOT,
  ...more,
})

/** What was sent, or how long it is when it is a file. */
async function sentWith(request: IncomingMessage): Promise<Record<string, unknown>> {
  const pieces: Uint8Array[] = []
  for await (const piece of request) pieces.push(piece as Uint8Array)
  const sent = Buffer.concat(pieces)
  if (request.headers['content-type'] !== 'application/json') return { bytes: sent.length }
  return JSON.parse(sent.toString()) as Record<string, unknown>
}

/** Answers as api.github.com does, for the few things we ask. Nothing leaves this machine. */
export async function standInGitHub() {
  let known: Known
  const asked: Asked[] = []
  let last = 500

  const answers: [RegExp, (parts: string[], body: Record<string, unknown>, type: string) => [number, unknown]][] = [
    [
      /^GET \/collaborators\/([^/]+)\/permission$/,
      ([login = '']) => {
        const permission = known.roles[login]
        return permission === undefined ? [404, {}] : [200, { permission, user: { login, type: 'User' } }]
      },
    ],
    [/^GET \/pulls\/12\/files$/, () => [200, known.files.map((filename) => ({ filename }))]],
    [/^GET \/pulls\/12$/, () => [200, { ...known.pull, node_id: 'PR_12', draft: known.isDraft }]],
    [/^GET \/compare\/\w+\.\.\.\w+$/, () => [200, { merge_base_commit: { sha: 'bbbbbbbbbb' }, files: [] }]],
    [
      /^GET \/git\/trees\/(\w+)$/,
      ([sha = '']) => {
        const files = Object.entries(known.trees[sha] ?? {})
        const tree = files.map(([path, sha]) => ({ path, sha, mode: '100644', type: 'blob' }))
        return [200, { sha: `tree-of-${sha}`, truncated: false, tree }]
      },
    ],
    [/^GET \/git\/blobs\/\w+$/, () => [200, { encoding: 'base64', content: '' }]],
    [
      /^GET \/git\/ref\/heads\/(.+)$/,
      ([name = '']) => {
        const sha = known.refs[name]
        return sha === undefined ? [404, {}] : [200, { object: { sha } }]
      },
    ],
    [
      /^GET \/git\/commits\/(\w+)$/,
      ([sha]) => {
        const one = known.commits.find((commit) => commit.sha === sha)
        if (one) return [200, one]
        return sha && known.trees[sha] ? [200, { sha, tree: { sha: `tree-of-${sha}` } }] : [404, {}]
      },
    ],
    [
      /^DELETE \/git\/refs\/heads\/(.+)$/,
      ([name = '']) => {
        known.refs = Object.fromEntries(Object.entries(known.refs).filter(([one]) => one !== name))
        return [204, null]
      },
    ],
    // GitHub leaves out the ones from elsewhere only when it is asked with the owner's name.
    [/^GET \/pulls\?head=family:(.+)$/, ([name = '']) => [200, known.openFrom.filter((one) => one === name)]],
    [/^POST \/git\/trees$/, () => [201, { sha: 'new-tree' }]],
    [
      /^POST \/git\/commits$/,
      (_parts, { message, parents }) => {
        const one = { sha: `d${String((last += 1))}`, message: String(message), parents: parents as string[] }
        known.commits.push(one)
        return [201, one]
      },
    ],
    [
      /^POST \/git\/refs$/,
      (_parts, { ref, sha }) => {
        known.refs[String(ref).replace('refs/heads/', '')] = String(sha)
        return [201, {}]
      },
    ],
    [
      /^PATCH \/git\/refs\/heads\/(.+)$/,
      ([name = ''], { sha }) => {
        known.refs[name] = String(sha)
        return [200, {}]
      },
    ],
    [/^GET \/commits\/\w+\/check-runs$/, () => [200, { check_runs: known.checks }]],
    [/^GET \/activity$/, () => [200, known.pushes]],
    [
      /^POST \/graphql$/,
      () => {
        if (known.drafts === 'refuses') {
          return [200, { data: null, errors: [{ message: 'Resource not accessible by integration' }] }]
        }
        known.isDraft = known.drafts === 'yes'
        return [200, { data: { convertPullRequestToDraft: { pullRequest: { isDraft: known.isDraft } } } }]
      },
    ],
    [/^GET \/issues\/12\/comments$/, () => [200, known.comments]],
    [
      /^POST \/issues\/12\/comments$/,
      (_parts, { body }) => [201, known.comments[known.comments.push(byUs((last += 1), String(body))) - 1]],
    ],
    [
      /^PATCH \/issues\/(?:comments\/)?(\d+)$/,
      ([id], body) => {
        const one = [...known.comments, ...known.issues].find(({ number }) => String(number) === id)
        return one ? [200, Object.assign(one, body)] : [404, {}]
      },
    ],
    [
      /^GET \/issues(?:\?labels=([\w-]+))?$/,
      ([label]) => [200, known.issues.filter(({ labels }) => !label || !labels || labels.includes(label))],
    ],
    [/^GET \/issues\/(\d+)$/, ([id]) => [200, known.issues.find(({ number }) => String(number) === id)]],
    [
      /^POST \/issues$/,
      (_parts, { body, title, labels }) => {
        const issue = byUs((last += 1), String(body), {
          created_at: new Date().toISOString(),
          title: String(title),
          labels: labels as string[],
        })
        known.issues.push(...known.meanwhile, issue)
        known.meanwhile = []
        return [201, issue]
      },
    ],
    [/^GET \/releases\/tags\/films$/, () => (known.assets ? [200, { id: 9 }] : [404, {}])],
    [
      /^POST \/releases$/,
      () => {
        known.assets = []
        return [201, { id: 9 }]
      },
    ],
    [/^GET \/releases\/9\/assets$/, () => [200, known.assets ?? []]],
    [
      /^POST \/releases\/9\/assets\?name=([\w.-]+)$/,
      ([name = ''], { bytes }, type) => {
        const asset = { id: (last += 1), name, type, bytes: Number(bytes) }
        known.assets?.push(asset)
        return [201, asset]
      },
    ],
    [
      /^DELETE \/releases\/assets\/(\d+)$/,
      ([id]) => {
        known.assets = (known.assets ?? []).filter((one) => String(one.id) !== id)
        return [204, null]
      },
    ],
  ]

  function found(asked: string, body: Record<string, unknown>, type: string): [number, unknown] {
    const [say] = answers.filter(([shape]) => shape.test(asked))
    const parts =
      say?.[0]
        .exec(asked)
        ?.slice(1)
        .map((one: string | undefined) => decodeURIComponent(one ?? '')) ?? []
    return say?.[1](parts, body, type) ?? [404, {}]
  }

  async function answer(request: IncomingMessage): Promise<[number, unknown]> {
    const { method = 'GET', url = '', headers } = request
    const type = headers['content-type'] ?? ''
    const body = await sentWith(request)
    const { pathname, searchParams } = new URL(url, 'http://localhost')
    const key = ['labels', 'name', 'head'].find((one) => searchParams.has(one))
    const more = key ? `?${key}=${String(searchParams.get(key))}` : ''
    const path = pathname.replace(`/repos/${REPOSITORY}`, '') + more
    asked.push({ method, path, body })
    if (headers.authorization !== 'Bearer made-up-token') return [401, {}]
    if (known.fails?.test(`${method} ${path}`)) return [500, {}]
    // All of ours fit on one page.
    if (searchParams.get('page') === '2') return [200, []]
    return found(`${method} ${path}`, body, type)
  }

  const server = createServer((request, response) => {
    void answer(request).then(([status, body]) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(status === 204 ? undefined : JSON.stringify(body))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  afterAll(() => {
    server.closeAllConnections()
    server.close()
  })
  const url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  return {
    env: {
      GITHUB_API_URL: url,
      GITHUB_GRAPHQL_URL: `${url}/graphql`,
      GITHUB_UPLOAD_URL: url,
      GITHUB_REPOSITORY: REPOSITORY,
      GITHUB_TOKEN: 'made-up-token',
    },
    asked,
    begin(more: Partial<Known>): Known {
      asked.length = 0
      known = {
        roles: { arjun: 'admin', meera: 'admin' },
        files: ['web-grey/src/ask.tsx'],
        ...{ trees: {}, refs: { main: 'aaaaaaaaaa' }, commits: [], checks: [], openFrom: [] },
        pushes: [{ after: 'abcdef0123', actor: { login: 'arjun' } }],
        pull: {},
        isDraft: true,
        drafts: 'yes',
        comments: [],
        issues: [],
        meanwhile: [],
        assets: null,
        fails: null,
        ...more,
      }
      known.refs = { ...known.refs }
      return known
    },
  }
}
