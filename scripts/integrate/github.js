import { appendFileSync, readFileSync } from 'node:fs'
import process from 'node:process'

const PATIENCE_MS = 60_000
const A_PAGE = 100
const PAGES_MAX = 30

/** What GitHub tells this run. Always read as data, never put into a script. */
export const event = () => JSON.parse(readFileSync(setting('GITHUB_EVENT_PATH'), 'utf8'))

/** Which pull request this is about, as the first job found it. */
export const pullNumber = () => Number(setting('NUMBER'))

/** @param {string} name */
export const setting = (name) => process.env[name] ?? ''

/** For the jobs after this one. Only words of ours. @param {Record<string, string>} all */
export function say(all) {
  const lines = Object.entries(all).map(([name, value]) => `${name}=${value}\n`)
  appendFileSync(setting('GITHUB_OUTPUT'), lines.join(''))
}

/** Anybody can read what this prints, so it is never what somebody else wrote. @param {string} text */
export const print = (text) => void process.stdout.write(`${text}\n`)

export const runUrl = () =>
  `${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}/actions/runs/${setting('GITHUB_RUN_ID')}`

/** This run, and which try of it. */
export const runId = () => `${setting('GITHUB_RUN_ID')}-${setting('GITHUB_RUN_ATTEMPT')}`

/**
 * Asks GitHub about our repository, with the rights of this job.
 *
 * @param {string} method
 * @param {string} path within the repository
 * @param {unknown} [body]
 * @returns {Promise<{ status: number, body: any }>}
 */
export function ask(method, path, body) {
  const url = `${setting('GITHUB_API_URL')}/repos/${setting('GITHUB_REPOSITORY')}${path}`
  return send(url, method, body === undefined ? undefined : JSON.stringify(body), 'application/json')
}

/** The same, for what has to work. @param {string} method @param {string} path @param {unknown} [body] */
export async function must(method, path, body) {
  const answer = await ask(method, path, body)
  if (answer.status >= 200 && answer.status < 300) return answer.body
  // Without the address, which could hold a name.
  const said = `GitHub answered ${String(answer.status)}`
  throw new Said(said, `${said} to ${method} ${path.replaceAll(/[^/]*\d[^/]*/g, '…')}`)
}

/** An error whose words are all our own, or a number, so anybody may read them. Never put into it what somebody else wrote. */
export class Said extends Error {
  /** @param {string} said @param {string} [more] for whoever may see everything */
  constructor(said, more = said) {
    super(more)
    this.said = said
  }
}

/** Every page of a list. @param {string} path @returns {Promise<any[]>} */
export async function all(path) {
  const found = []
  for (let page = 1; page <= PAGES_MAX; page += 1) {
    const some = await must('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=${A_PAGE}&page=${page}`)
    found.push(...some)
    if (some.length < A_PAGE) break
  }
  return found
}

/** @param {string} query @param {object} variables */
export const askGraphQl = (query, variables) =>
  send(setting('GITHUB_GRAPHQL_URL'), 'POST', JSON.stringify({ query, variables }), 'application/json')

/**
 * Sends one file. `wait` is how many milliseconds GitHub wants us to wait, or 0.
 *
 * @param {number} release
 * @param {string} name
 * @param {string} type
 * @param {Uint8Array<ArrayBuffer>} bytes
 */
export async function upload(release, name, type, bytes) {
  const host = setting('GITHUB_UPLOAD_URL') || 'https://uploads.github.com'
  const url = `${host}/repos/${setting('GITHUB_REPOSITORY')}/releases/${release}/assets?name=${encodeURIComponent(name)}`
  const { status, wait } = await send(url, 'POST', bytes, type)
  return { status, wait }
}

/**
 * @param {string} url
 * @param {string} method
 * @param {string | Uint8Array<ArrayBuffer> | undefined} body
 * @param {string} type
 */
async function send(url, method, body, type) {
  const answer = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${setting('GITHUB_TOKEN')}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(body === undefined ? {} : { 'content-type': type }),
    },
    ...(body === undefined ? {} : { body }),
    signal: AbortSignal.timeout(PATIENCE_MS),
  })
  const wait = (Number(answer.headers.get('retry-after')) || 0) * 1000
  return { status: answer.status, wait, body: await answer.json().catch(() => null) }
}
