import { afterEach, expect, vi } from 'vitest'
import { WEB_ORIGIN } from './api'
import { openBrowser } from './browser'
import { createTestDatabase } from './database'
import { LIVE_SETTINGS } from './live'
import { webm } from './made/webm'
import { must } from './people'
import { startsPoolers } from './pooler'
import type { Pooler } from './pooler'
import { createStandInR2 } from './r2'
import type { StandInR2 } from './r2'
import { createStandInResend } from './resend'
import type { StandInResend } from './resend'
import { createStandInSarvam } from './sarvam'
import type { StandInSarvam } from './sarvam'
import { createStandInSupabase } from './supabase'
import type { StandInSupabase } from './supabase'
import { WEBM } from './made/voices'

interface Run {
  waitUntil: (work: Promise<unknown>) => void
  passThroughOnException: () => void
}
interface Entry {
  fetch: (request: Request, env: object, run: Run) => Response | Promise<Response>
  scheduled?: (event: object, env: object, run: Run) => void | Promise<void>
}

export interface Deployed {
  pooler: Pooler
  supabase: StandInSupabase
  r2: StandInR2
  sarvam: StandInSarvam
  resend: StandInResend
  /** Requests for pages, pictures and code of the website. */
  pages: string[]
  /** Every request to anywhere else. */
  strays: string[]
  /** What Cloudflare hands the Worker. A test may change it. */
  env: Record<string, unknown>
  /** What anyone at all can ask of it. A path is on our own address. */
  visit: (address: string, init?: RequestInit) => Promise<Response>
  browser: (linkUrl?: string) => ReturnType<typeof openBrowser>['call']
  cookiesOf: (call: ReturnType<typeof openBrowser>['call']) => string
  /** Waits for whatever goes on after an answer. */
  settle: () => Promise<void>
  /** Once a minute. */
  tick: () => Promise<void>
  /** Everything it wrote to its log. */
  log: () => string
}

export const PAGE = '<!doctype html><title>Anvaya</title>'

/** The deployed app, as Cloudflare would run it, with stand-ins for everything outside. */
export function deploysWorkers(): (settings?: Record<string, unknown>) => Promise<Deployed> {
  const startPooler = startsPoolers()
  const settling: (() => Promise<void>)[] = []
  afterEach(async () => {
    // They share one database, so nothing may go on into the next test.
    for (const settle of settling.splice(0)) await settle().catch(() => undefined)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
  return async (settings = {}) => {
    const pooler = await startPooler(await createTestDatabase(), 'plain')
    const [supabase, r2] = [createStandInSupabase(), createStandInR2()]
    const [sarvam, resend] = [createStandInSarvam(), createStandInResend()]
    const [pages, strays, logged]: [string[], string[], unknown[][]] = [[], [], []]
    const waiting: Promise<unknown>[] = []
    const cookies = new Map<unknown, () => string>()
    vi.stubGlobal('fetch', outsideWith({ supabase, r2, sarvam, resend }, strays))
    for (const way of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, way).mockImplementation((...said: unknown[]) => void logged.push(said))
    }

    const env: Deployed['env'] = {
      ...LIVE_SETTINGS,
      HYPERDRIVE: { connectionString: pooler.url() },
      ASSETS: {
        fetch: (input: Request | string | URL) => {
          pages.push(new URL(input instanceof Request ? input.url : String(input)).pathname)
          return Promise.resolve(assetAt(pages.at(-1) ?? ''))
        },
      },
      ...settings,
    }
    const { default: worker } = (await import('../../api/src/index')) as unknown as { default: Entry }
    const run: Run = { waitUntil: (work) => void waiting.push(work), passThroughOnException: () => undefined }
    const visit = async (address: string, init?: RequestInit) =>
      worker.fetch(new Request(new URL(address, WEB_ORIGIN), init), env, run)
    const settle = async () => {
      while (waiting.length > 0) await Promise.all(waiting.splice(0))
    }

    settling.push(settle)

    return {
      pooler,
      supabase,
      r2,
      sarvam,
      resend,
      pages,
      strays,
      env,
      visit,
      settle,
      browser: (linkUrl) => {
        const send = (request: Request) => worker.fetch(request, env, run)
        const opened = openBrowser({ send, baseUrl: `${WEB_ORIGIN}/api`, linkUrl })
        cookies.set(opened.call, opened.cookies)
        return opened.call
      },
      cookiesOf: (call) => cookies.get(call)?.() ?? '',
      tick: async () => {
        expect(worker.scheduled, 'scheduled, beside fetch, in api/src/index.ts').toBeTypeOf('function')
        await worker.scheduled?.({ cron: '* * * * *', scheduledTime: Date.now(), type: 'scheduled' }, env, run)
        await settle()
      },
      log: () => logged.flat().map(written).join('\n'),
    }
  }
}

/** Appa tells his story from his own phone, straight to storage. */
export async function appaAnswersFromAfar(live: Deployed, linkUrl: string): Promise<void> {
  const appa = live.browser(linkUrl)
  const { audioId, uploadUrl } = must(await appa('startAnswerUpload', WEBM))
  const sent = await live.r2.phone(
    'PUT',
    uploadUrl,
    { 'content-type': 'audio/webm', 'if-none-match': '*' },
    webm({ live: true, sound: true }),
  )
  expect(sent.status).toBe(200)
  must(await appa('answer', { audioId, aiAllowed: true }))
}

/** All that Cloudflare's log would keep of something. */
const written = (one: unknown): string =>
  one instanceof Error
    ? `${one.stack ?? ''} ${JSON.stringify(one, Object.getOwnPropertyNames(one))} ${written(one.cause)}`
    : typeof one === 'string'
      ? one
      : JSON.stringify(one)

/** As Cloudflare is set to serve the website: any address without a file of its own gets the page. */
function assetAt(path: string): Response {
  return path.startsWith('/assets/')
    ? new Response('made = 1', { headers: { 'content-type': 'text/javascript' } })
    : new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

type Outside = Pick<Deployed, 'supabase' | 'r2' | 'sarvam' | 'resend'>

/** Nothing reaches the network, not even by mistake. */
export function outsideWith({ supabase, r2, sarvam, resend }: Outside, strays: string[]): typeof fetch {
  return async (input, init) => {
    const { hostname } = new URL(input instanceof Request ? input.url : String(input))
    if (hostname.endsWith('.r2.cloudflarestorage.com')) return r2.send(input, init)
    if (hostname.endsWith('.supabase.co')) return supabase.send(input, init)
    if (hostname === 'api.sarvam.ai' || hostname === 'storage.test') return sarvam.send(input, init)
    if (hostname === 'api.resend.com') return resend.send(input, init)
    strays.push(hostname)
    throw new Error('Asked somebody nobody knows')
  }
}
