import { appendFileSync } from 'node:fs'
import process from 'node:process'

const PATIENCE_MS = 60_000
const PAGE = 100

/** A setting of this run. Missing ones are a mistake in the workflow. @param {string} name */
export function setting(name) {
  const value = process.env[name]
  if (value === undefined) throw new Error(`${name} is missing`)
  return value
}

/** @param {string} text */
export const print = (text) => void process.stdout.write(`${text}\n`)

/** For people, on the page of the run. @param {string} text */
export const summarise = (text) => appendFileSync(setting('GITHUB_STEP_SUMMARY'), `${text}\n`)

/** For the jobs after this one. @param {Record<string, string>} outputs */
export function tell(outputs) {
  for (const [name, value] of Object.entries(outputs)) {
    if (/[\r\n]/.test(value)) throw new Error(`${name} must be one line`)
    appendFileSync(setting('GITHUB_OUTPUT'), `${name}=${value}\n`)
  }
}

/**
 * Ends here, with the reason where people look first.
 * @param {string} why
 * @returns {never}
 */
export function stop(why) {
  summarise(`**Stopped.** ${why}`)
  print(why)
  process.exit(1)
}

/**
 * @param {string} method
 * @param {string} path within our repository
 * @param {unknown} [body]
 * @returns {Promise<{ status: number, body: any }>}
 */
export const ask = (method, path, body) =>
  send(method, `${setting('GITHUB_API_URL')}/repos/${setting('GITHUB_REPOSITORY')}${path}`, body)

/** The same, and anything but a yes ends it. @param {string} method @param {string} path @param {unknown} [body] */
export async function must(method, path, body) {
  const answer = await ask(method, path, body)
  if (answer.status >= 300) throw new Error(`GitHub answered ${answer.status} to ${method} ${path}`)
  return answer.body
}

/** Every page of a list. @param {string} path @returns {Promise<any[]>} */
export async function all(path) {
  const found = []
  for (let page = 1; ; page += 1) {
    const some = await must('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=${PAGE}&page=${page}`)
    found.push(...some)
    if (some.length < PAGE) return found
  }
}

/**
 * Puts a file beside a release.
 *
 * @param {{ upload_url: string }} release
 * @param {string} name
 * @param {string | Uint8Array<ArrayBuffer>} content
 * @param {string} [type]
 */
export async function attach({ upload_url: address }, name, content, type = 'application/json') {
  const to = `${address.replace(/\{.*$/, '')}?name=${encodeURIComponent(name)}`
  const { status } = await send('POST', to, content, type)
  if (status >= 300) throw new Error(`GitHub answered ${status} to a file for the release`)
}

/** @param {{ url: string }} asset @returns {Promise<any>} */
export async function readAsset({ url }) {
  const { status, body } = await send('GET', url, undefined, undefined, 'application/octet-stream')
  return status < 300 ? body : null
}

/**
 * @param {string} method
 * @param {string} address
 * @param {unknown} body
 * @param {string} [type] of a body that is a file already
 * @param {string} [accept]
 */
async function send(method, address, body, type, accept = 'application/vnd.github+json') {
  const sent = type ? /** @type {string | Uint8Array<ArrayBuffer>} */ (body) : JSON.stringify(body)
  const answer = await fetch(address, {
    method,
    headers: {
      accept,
      authorization: `Bearer ${setting('GITHUB_TOKEN')}`,
      'x-github-api-version': '2022-11-28',
      ...(body !== undefined && { 'content-type': type ?? 'application/json' }),
    },
    ...(body !== undefined && { body: sent }),
    signal: AbortSignal.timeout(PATIENCE_MS),
  })
  const text = await answer.text()
  return { status: answer.status, body: readJson(text) }
}

/** @param {string} text */
function readJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
