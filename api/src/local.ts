import type { IncomingMessage, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Duplex } from 'node:stream'
import { createAdaptorServer } from '@hono/node-server'
import { createAnvaya } from './anvaya'
import { aiChoice, settingOr } from './choices'
import type { Settings } from './choices'
import { anvayaSettingsIn } from './anvaya-settings'
import { chooseProviders } from './choose-providers'
import type { Providers } from './choose-providers'
import type { LocalLive } from './integrations/local'
import { askedAt, FILES_AT } from './integrations/local'

/** Only this machine can reach it. */
const HOST = '127.0.0.1'
const CATCH_UP_MS = 60_000
/** How long a file may go on playing after we were asked to stop. */
const GOODBYE_MS = 3000

/** The whole backend on the build machine, with no account anywhere. */
export async function startLocal(settings: Settings): Promise<{ url: string; close: () => Promise<void> }> {
  refuseUnreachable(settings)
  const chosen = anvayaSettingsIn(settings)
  const providers = await chooseProviders(settings)
  const working = new Set<Promise<void>>()

  function background(work: Promise<void>): void {
    const done = work
      .then(deliverCallbacks)
      .catch(report)
      .finally(() => working.delete(done))
    working.add(done)
  }
  async function deliverCallbacks(): Promise<void> {
    for (let message = providers.nextCallback(); message; message = providers.nextCallback()) await app.request(message)
  }

  const { app, tick } = createAnvaya(providers, {
    ...chosen,
    report,
    background,
  })
  const answer = async (received: Request): Promise<Response> => {
    const request = plain(received)
    const { origin, pathname } = new URL(request.url)
    return providers.followLink && pathname.startsWith(FILES_AT)
      ? providers.followLink(request)
      : askedAt.run(origin, async () => app.fetch(request))
  }

  const server = createAdaptorServer({ fetch: answer, overrideGlobalObjects: false }) as Server
  if (providers.live) answerKnocks(server, providers.live, async (request) => app.fetch(request))
  try {
    await listen(server, Number(settingOr(settings, 'PORT', '8787')))
  } catch (error) {
    await providers.close()
    throw error
  }

  let catchingUp = false
  const catchUp = () => {
    if (catchingUp) return
    catchingUp = true
    background(tick().finally(() => (catchingUp = false)))
  }
  catchUp()
  const timer = setInterval(catchUp, CATCH_UP_MS)

  const url = `http://${HOST}:${String((server.address() as AddressInfo).port)}`
  print(`Anvaya is at ${url}. ${whatIsKept(providers)}`)
  return {
    url,
    async close() {
      clearInterval(timer)
      providers.live?.close()
      await stop(server)
      while (working.size > 0) await Promise.all(working)
      await providers.close()
    },
  }
}

/** A browser that wants a WebSocket. It is asked for like anything else, and who may not have one gets our usual refusal. */
function answerKnocks(server: Server, live: LocalLive, answer: (request: Request) => Promise<Response>): void {
  const knocks = async (message: IncomingMessage, socket: Duplex, head: Buffer) => {
    const { url = '/', headers, rawHeaders } = message
    const pairs = rawHeaders.flatMap((name, i): [string, string][] =>
      i % 2 === 0 ? [[name, rawHeaders[i + 1] ?? '']] : [],
    )
    const request = new Request(new URL(url, `http://${headers.host ?? HOST}`), { headers: pairs })
    live.expect(request, { message, socket, head })
    const said = await answer(request)
    if (!said.ok) socket.end(`HTTP/1.1 ${String(said.status)} Refused\r\nconnection: close\r\n\r\n${await said.text()}`)
  }
  server.on('upgrade', (message, socket, head) => {
    socket.on('error', () => socket.destroy())
    knocks(message, socket, head).catch((error: unknown) => {
      report(error)
      socket.destroy()
    })
  })
}

/** The server's own kind of request can't be copied, which Hono does to check how long a body is. */
function plain({ url, method, headers, body, signal }: Request): Request {
  const streaming = { body, duplex: 'half' }
  return new Request(url, { method, headers, signal, ...(body ? streaming : {}) })
}

function listen(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject).listen(port, HOST, resolve)
  })
}

async function stop(server: Server): Promise<void> {
  const impatient = setTimeout(() => {
    server.closeAllConnections()
  }, GOODBYE_MS)
  await new Promise((resolve) => server.close(resolve))
  clearTimeout(impatient)
}

/** Sarvam says when it has finished by calling us, so it needs an address it can reach. */
function refuseUnreachable(settings: Settings): void {
  if (aiChoice(settings, 'AI_SPEECH') !== 'sarvam') return
  const callbackUrl = settingOr(settings, 'SARVAM_CALLBACK_URL', '')
  const { protocol, hostname } = URL.canParse(callbackUrl) ? new URL(callbackUrl) : { protocol: '', hostname: '' }
  // A public name ends in letters. An address made of numbers doesn't, and neither does "localhost" have a dot.
  const isPublic = /\.[a-z][a-z0-9-]+$/.test(hostname) && !/\.(?:localhost|local|internal|lan)$/.test(hostname)
  if (protocol === 'https:' && isPublic) return
  throw new Error(
    "Sarvam can't call back to this machine. Set SARVAM_CALLBACK_URL to a public https address that leads here, or AI_SPEECH=rehearsal.",
  )
}

function whatIsKept({ folder, followLink }: Providers): string {
  if (!followLink) return 'It uses the real database and the real storage.'
  if (folder === null) return 'It forgets everything when it stops.'
  return `It keeps everything in ${folder}: made-up families only, never a real family's stories.`
}

function print(text: string): void {
  process.stdout.write(`${text}\n`)
}

function report(error: unknown): void {
  print(error instanceof Error ? (error.stack ?? error.message) : 'Something went wrong')
}
