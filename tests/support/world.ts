import type { PGlite, Transaction } from '@electric-sql/pglite'
import { createAnvaya } from '../../api/src/anvaya'
import { createFakeAi, createFakeEmail, createFakeFiles, createFakeSignIn } from '../../api/src/integrations/fake'
import type { FakeAi, FakeEmail, FakeFiles, FakeSignIn } from '../../api/src/integrations/fake'
import type { AiPorts, DatabasePort } from '../../api/src/integrations/ports'
import { createClient } from '../../web/src/api/client'
import type { Call } from '../../web/src/api/client'
import type { PutFile } from '../../web/src/recording/outbox'
import { WEB_ORIGIN } from './api'
import { createTestDatabase } from './database'

export interface World {
  db: PGlite
  /** Unexpected errors. A passing use case leaves this empty. */
  problems: unknown[]
  /** A new browser with no cookies. */
  browser: (linkUrl?: string) => Call
  /** The cookie a browser holds now, as a thief might copy it. */
  cookieOf: (browser: Call) => string
  /** A raw request, for trying what the web client would never do. */
  send: (method: string, path: string, headers: Record<string, string>) => Promise<Response>
  /** What a phone does with an upload link. */
  upload: (uploadUrl: string) => void
  /** The same, as the outbox sees it. */
  put: PutFile
  ai: FakeAi
  email: FakeEmail
  files: FakeFiles
  signIn: FakeSignIn
  /** Delivers a message from an outside service, and gives back the status. */
  receive: (message: Request) => Promise<number>
  /** Lets every background step finish, including the speech service calling back. */
  settle: () => Promise<void>
  /** The regular catch-up, as if a few minutes had passed. */
  tick: () => Promise<void>
}

export interface WorldOptions {
  dailyLimitPaise?: number
  /** Real adapters with a stand-in network, instead of the rehearsal. */
  outside?: { ai: AiPorts; nextCallback: () => Request | null }
}

/** All of Anvaya with a real database and router. Only outside services are fake. */
export async function createWorld({ dailyLimitPaise = 7500, outside }: WorldOptions = {}): Promise<World> {
  const db = await createTestDatabase()
  const problems: unknown[] = []
  const files = createFakeFiles()
  const ai = createFakeAi()
  const email = createFakeEmail()
  const signIn = createFakeSignIn()
  const working: Promise<void>[] = []
  const { app, tick } = createAnvaya(
    { database: asPort(db), signIn, files, ai: outside?.ai ?? ai, email },
    {
      webOrigin: WEB_ORIGIN,
      report: (error) => problems.push(error),
      dailyLimitPaise,
      background: (work) => working.push(work),
    },
  )

  const settle = async () => {
    for (;;) {
      await Promise.all(working.splice(0))
      const callback = (outside ?? ai).nextCallback()
      if (callback) await app.request(callback)
      else if (working.length === 0) return
    }
  }

  const cookies = new Map<Call, () => string>()
  const browser = (linkUrl?: string) => {
    let cookie = ''
    const send: typeof fetch = async (url, init) => {
      const request = new Request(url, init)
      request.headers.set('origin', WEB_ORIGIN)
      if (cookie) request.headers.set('cookie', cookie)
      const response = await app.request(request)
      const set = response.headers.get('set-cookie')
      if (set !== null) cookie = set.includes('Max-Age=0') ? '' : (set.split(';')[0] ?? '')
      return response
    }
    const linkToken = linkUrl === undefined ? '' : linkTokenIn(linkUrl)
    const call = createClient({ baseUrl: 'https://api.anvaya.test', linkToken, fetch: send })
    cookies.set(call, () => cookie)
    return call
  }

  return {
    db,
    problems,
    browser,
    cookieOf: (call) => cookies.get(call)?.() ?? '',
    ai,
    email,
    files,
    signIn,
    settle,
    receive: async (message) => (await app.request(message)).status,
    tick: async () => {
      await tick()
      await settle()
    },
    send: async (method, path, headers) => app.request(path, { method, headers: { origin: WEB_ORIGIN, ...headers } }),
    upload: files.receive,
    put: (url) => {
      files.receive(url)
      return Promise.resolve(true)
    },
  }
}

/** The token travels after "#", which browsers never send to a server. */
export function linkTokenIn(linkUrl: string): string {
  return new URL(linkUrl).hash.slice(1)
}

function asPort(db: PGlite | Transaction): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) => (await db.query<Row>(sql, [...params])).rows,
    transaction: (work) => ('transaction' in db ? db.transaction((tx) => work(asPort(tx))) : work(asPort(db))),
  }
}
