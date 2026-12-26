import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'

/** @typedef {(method: string, params?: object) => Promise<any>} Ask */
/** @typedef {{ ask: Ask, on: (method: string, listen: (params: any) => void) => void, close: () => Promise<void> }} Tab */
/** @typedef {{ newPhone: () => Promise<Tab>, close: () => Promise<void> }} Browser */

const STARTS_WITHIN_MS = 30_000

/**
 * The Chrome of this machine, without a window. It hears `voice` in place of a microphone, and finds only this machine.
 *
 * @param {string} voice a WAV file
 * @param {string[]} [more] other flags. A later one counts instead of ours
 * @returns {Promise<Browser>}
 */
export async function openBrowser(voice, more = []) {
  const folder = await mkdtemp(join(tmpdir(), 'anvaya-chrome-'))
  const chrome = spawn(
    process.env.CHROME ?? 'google-chrome',
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${folder}`,
      '--no-first-run',
      '--disable-background-networking',
      '--disable-component-update',
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${voice}`,
      '--force-color-profile=srgb',
      '--hide-scrollbars',
      '--lang=en-IN',
      ...more,
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  const ended = new Promise((resolve) => chrome.once('exit', resolve).once('error', resolve))
  const close = async () => {
    chrome.kill()
    await ended
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  }
  try {
    const { ask, tabOf } = await connect(await addressIn(folder))
    return {
      /** With cookies of its own, like another phone. */
      async newPhone() {
        const { browserContextId } = await ask('Target.createBrowserContext')
        const { targetId } = await ask('Target.createTarget', { url: 'about:blank', browserContextId })
        const { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true })
        const leave = async () => void (await ask('Target.disposeBrowserContext', { browserContextId }))
        return { ...tabOf(sessionId), close: leave }
      },
      close,
    }
  } catch (error) {
    await close()
    throw error
  }
}

/** @param {string} folder */
async function addressIn(folder) {
  for (const end = Date.now() + STARTS_WITHIN_MS; Date.now() < end; await sleep(100)) {
    const [port, path] = (await readFile(join(folder, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')
    if (port && path) return `ws://127.0.0.1:${port}${path}`
  }
  throw new Error('Chrome didn’t start. CHROME says where it is.')
}

/** @param {string} url */
async function connect(url) {
  const socket = new globalThis.WebSocket(url)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = () => reject(new Error('Chrome does not answer'))
  })
  /** @type {Map<number, { resolve: (result: any) => void, reject: (error: Error) => void, method: string }>} */
  const waiting = new Map()
  /** @type {{ session: string | undefined, method: string, listen: (params: any) => void }[]} */
  const listening = []
  let last = 0
  socket.onclose = () => {
    for (const { reject } of waiting.values()) reject(new Error('Chrome has gone'))
  }
  socket.onmessage = ({ data }) => {
    const { id, sessionId, method, params, result, error } = JSON.parse(String(data))
    if (id === undefined) {
      for (const one of listening) if (one.method === method && one.session === sessionId) one.listen(params)
      return
    }
    const asked = waiting.get(id)
    waiting.delete(id)
    if (error) asked?.reject(new Error(`${asked.method}: ${error.message}`))
    else asked?.resolve(result)
  }
  /** @param {string} [sessionId] @returns {Ask} */
  const askIn =
    (sessionId) =>
    (method, params = {}) =>
      new Promise((resolve, reject) => {
        last += 1
        waiting.set(last, { resolve, reject, method })
        socket.send(JSON.stringify({ id: last, method, params, ...(sessionId && { sessionId }) }))
      })
  return {
    ask: askIn(),
    /** @param {string} session */
    tabOf: (session) => ({
      ask: askIn(session),
      /** @param {string} method @param {(params: any) => void} listen */
      on: (method, listen) => void listening.push({ session, method, listen }),
    }),
  }
}

/** Runs a function of ours in the page, with plain values. @param {Tab} tab @param {Function} what @param {unknown[]} given */
export async function inPage({ ask }, what, ...given) {
  const { result, exceptionDetails } = await ask('Runtime.evaluate', {
    expression: `(${what})(...${JSON.stringify(given)})`,
    awaitPromise: true,
    returnByValue: true,
  })
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? 'The page threw something')
  return result.value
}
