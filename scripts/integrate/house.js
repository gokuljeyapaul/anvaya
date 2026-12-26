import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { runnerImport } from 'vite'
import { ARJUN, CIRCLE } from './made-up.js'

export const PROJECT = join(import.meta.dirname, '../..')
const STARTS_WITHIN_MS = 60_000
const PATIENCE_MS = 30_000
const SAID_MAX = 20_000

/**
 * Starts the real backend, which forgets everything when it stops, with a made-up family in it. It gets none of our
 * settings but these, so nothing live can be reached.
 *
 * @param {string} origin where the pages are
 * @param {string} voice a WAV file
 * @param {string} [project] whose backend
 */
export async function openHouse(origin, voice, project = PROJECT) {
  const port = await freePort()
  const { PATH = '', HOME = '' } = process.env
  const backend = spawn(process.execPath, ['api/run-local.js'], {
    cwd: project,
    env: { PATH, HOME, PORT: String(port), WEB_ORIGIN: origin, DATABASE: 'memory', FILES: 'memory', AI: 'rehearsal' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let said = ''
  for (const from of [backend.stdout, backend.stderr]) {
    from.on('data', (some) => (said = (said + String(some)).slice(-SAID_MAX)))
  }
  const ended = new Promise((resolve) => backend.once('exit', resolve))
  const close = async () => {
    backend.kill()
    await ended
  }

  const url = `http://127.0.0.1:${port}`
  try {
    await eventually(STARTS_WITHIN_MS, async () => {
      if (backend.exitCode !== null) throw new Error('It ended')
      return (await fetch(`${url}/health`)).ok
    })
    const family = await moveIn({ url, origin, project }, await readFile(voice))
    return { port, close, said: () => said, ...family }
  } catch (error) {
    await close()
    throw new Error(`The backend didn’t start: ${/** @type {Error} */ (error).message}\n${said}`, { cause: error })
  }
}

/** @param {{ url: string, origin: string, project: string }} where @param {Uint8Array<ArrayBuffer>} sound */
async function moveIn({ url, origin, project }, sound) {
  /** What the browser would keep, and we have to give back. */
  let cookies = ''
  /** @param {string} method @param {string} path @param {object} [body] @param {string} [link] */
  async function does(method, path, body, link) {
    const answer = await fetch(`${url}/v1${path}`, {
      method,
      headers: {
        origin,
        cookie: link ? '' : cookies,
        ...(body && { 'content-type': 'application/json' }),
        ...(link && { [linkHeader]: link }),
      },
      ...(body && { body: JSON.stringify(body) }),
    })
    const set = answer.headers.getSetCookie().map((one) => one.split(';')[0])
    if (set.length > 0) cookies = set.join('; ')
    if (!answer.ok) throw new Error(`${method} ${path} answered ${answer.status}`)
    return answer.status === 204 ? null : answer.json()
  }
  const { module: shared } = await runnerImport(join(project, 'shared/src/index.ts'), {
    configFile: false,
    logLevel: 'error',
  })
  const linkHeader = shared.LINK_HEADER

  await does('POST', '/accounts', ARJUN)
  await does('PUT', '/me/consents/ai_processing', { granted: true })
  const circle = await does('POST', '/circles', CIRCLE)
  const appa = circle.members.find((/** @type {any} */ one) => !one.joined)

  /** @param {string} path @param {string} [link] */
  async function records(path, link) {
    const about = { contentType: 'audio/wav', bytes: sound.length }
    const { audioId, uploadUrl } = await does('POST', path, about, link)
    const headers = { 'content-type': about.contentType, 'if-none-match': '*' }
    const sent = await fetch(uploadUrl, { method: 'PUT', headers, body: sound })
    if (!sent.ok) throw new Error(`A recording was refused with ${sent.status}`)
    return audioId
  }
  return {
    helplines: helplinesIn(shared),
    /** Whether the backend has a request, by its contract. */
    isKnown: knownIn(shared),
    /** Arjun's, so that a phone of his can be signed in already. */
    session: () => cookies.split('; ').map((one) => /** @type {[string, string]} */ (one.split(/=(.*)/s).slice(0, 2))),
    /** Asks Appa aloud, and gives back the private link. */
    async asked() {
      const question = { kind: 'audio', audioId: await records('/recordings') }
      const body = { tellerId: appa.id, question, withoutJoining: true }
      const { linkUrl } = await does('POST', `/circles/${circle.id}/threads`, body)
      return String(linkUrl)
    },
    /** Appa answers from his link, and the story is there once it was looked at. @param {string} linkUrl */
    async answered(linkUrl) {
      const secret = new URL(linkUrl).hash.slice(1)
      const audioId = await records('/question/recordings', secret)
      await does('PUT', '/question/answer', { audioId, aiAllowed: true }, secret)
      await eventually(PATIENCE_MS, this.hasNews)
    },
    hasNews: async () => (await does('GET', '/me/news')).items.length > 0,
  }
}

/**
 * What Arjun has to be shown when he isn't well: `first` at once, and `all` after one tap at most. They are every number
 * for a grown-up, and where to look abroad. None when the contract is from before there were any.
 *
 * @typedef {{ first: string[], all: string[] }} Helplines
 * @param {any} shared
 * @returns {Helplines}
 */
export function helplinesIn({ helplinesFor, helpFor, HOME_COUNTRY, CONTACTS }) {
  if (!HOME_COUNTRY) return { first: [], all: [] }
  const phonesOf = (/** @type {{ phones: string[] }[]} */ lines) => lines.flatMap(({ phones }) => phones)
  const all = [...phonesOf(helplinesFor(HOME_COUNTRY, false)), new URL(CONTACTS.helplineDirectory).host]
  return { first: helpFor ? phonesOf(helpFor(HOME_COUNTRY, false).first) : all, all }
}

/** @param {any} shared @returns {(method: string, path: string) => boolean} */
export function knownIn({ API_VERSION, contract }) {
  const shapes = Object.values(contract).map(({ method, path }) => ({
    method,
    shape: new RegExp(`^${API_VERSION}${path.replaceAll(/:\w+/g, '[^/]+')}/?$`),
  }))
  return (method, path) => {
    const [address = ''] = path.split('?')
    const asked = method === 'HEAD' ? 'GET' : method
    return shapes.some((one) => one.method === asked && one.shape.test(address))
  }
}

/** @param {number} within @param {() => Promise<boolean>} isSo */
export async function eventually(within, isSo) {
  let why = 'It took too long'
  for (const end = Date.now() + within; Date.now() < end; await sleep(200)) {
    try {
      if (await isSo()) return
    } catch (error) {
      why = /** @type {Error} */ (error).message
    }
  }
  throw new Error(why)
}

/** @returns {Promise<number>} */
const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (server.address())
      server.close(() => resolve(port))
    })
  })
