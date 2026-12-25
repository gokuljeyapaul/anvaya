import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createAdaptorServer } from '@hono/node-server'
import { createAnvaya } from './anvaya'
import { aiChoice, settingOr } from './choices'
import type { Settings } from './choices'
import { circleLimitsIn } from './circle-limits'
import { chooseProviders, webOriginIn } from './choose-providers'
import { mediaLimitsIn } from './media-limits'
import { askedAt, FILES_AT } from './integrations/local'

/** Only this machine can reach it. */
const HOST = '127.0.0.1'
const CATCH_UP_MS = 60_000
/** How long a file may go on playing after we were asked to stop. */
const GOODBYE_MS = 3000

/** The whole backend on the build machine, with no account anywhere. */
export async function startLocal(settings: Settings): Promise<{ url: string; close: () => Promise<void> }> {
  refuseUnreachable(settings)
  const limits = { ...circleLimitsIn(settings), ...mediaLimitsIn(settings) }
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
    ...limits,
    webOrigin: webOriginIn(settings),
    report,
    dailyLimitPaise: Number(settingOr(settings, 'DAILY_LIMIT_INR', '75')) * 100,
    background,
  })
  const answer = async (received: Request): Promise<Response> => {
    const request = plain(received)
    const { origin, pathname } = new URL(request.url)
    return pathname.startsWith(FILES_AT)
      ? providers.files.respond(request)
      : askedAt.run(origin, async () => app.fetch(request))
  }

  const server = createAdaptorServer({ fetch: answer, overrideGlobalObjects: false }) as Server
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
  print(`Anvaya is at ${url}. ${whatIsKept(providers.folder)}`)
  return {
    url,
    async close() {
      clearInterval(timer)
      await stop(server)
      while (working.size > 0) await Promise.all(working)
      await providers.close()
    },
  }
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

function whatIsKept(folder: string | null): string {
  if (folder === null) return 'It forgets everything when it stops.'
  return `It keeps everything in ${folder}: made-up families only, never a real family's stories.`
}

function print(text: string): void {
  process.stdout.write(`${text}\n`)
}

function report(error: unknown): void {
  print(error instanceof Error ? (error.stack ?? error.message) : 'Something went wrong')
}
