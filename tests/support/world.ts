import type { PGlite, Transaction } from '@electric-sql/pglite'
import { createAnvaya } from '../../api/src/anvaya'
import { createFakeAi, createFakeEmail, createFakeSignIn } from '../../api/src/integrations/fake'
import type { FakeAi, FakeEmail, FakeSignIn } from '../../api/src/integrations/fake'
import type { AiPorts, DatabasePort } from '../../api/src/integrations/ports'
import type { Call } from '../../web/src/api/client'
import type { PutFile } from '../../web/src/recording/outbox'
import { WEB_ORIGIN } from './api'
import { openBrowser } from './browser'
import { createTestDatabase } from './database'
import { giveJudge } from './judge'
import type { Judgement } from './judge'
import { createStorage } from './storage'
import type { Storage } from './storage'

export interface World {
  db: PGlite
  /** Every query the backend has sent, in order. */
  queries: string[]
  /** Starts a second copy of the backend, as a new release does. Browsers reach that one from now on. */
  restart: () => void
  /** Unexpected errors. A passing use case leaves this empty. */
  problems: unknown[]
  /** A new browser with no cookies. */
  browser: (linkUrl?: string) => Call
  /** The cookie a browser holds now, as a thief might copy it. */
  cookieOf: (browser: Call) => string
  /** A raw request, for trying what the web client would never do. */
  send: (method: string, path: string, headers: Record<string, string>) => Promise<Response>
  /** What a phone does with an upload link. Without a file, it sends a small recording of the promised type. */
  upload: Storage['receive']
  /** The same, as the outbox sees it. */
  put: PutFile
  ai: FakeAi
  /** Decides whether a story can become a show. */
  judge: { says: Judgement }
  email: FakeEmail
  files: Storage
  signIn: FakeSignIn
  /** Delivers a message from an outside service, and gives back the status. */
  receive: (message: Request) => Promise<number>
  /** Lets every background step finish, including the speech service calling back. */
  settle: () => Promise<void>
  /** The regular catch-up, as if a few minutes had passed. */
  tick: () => Promise<void>
}

export interface WorldOptions {
  /** A database with something in it already. Otherwise an empty one. */
  db?: PGlite
  dailyLimitPaise?: number
  /** How many people a circle holds, and how many of them can be core members. */
  circlePeopleMax?: number
  circleCoreMax?: number
  /** The biggest file of each kind, in MB. */
  mediaPictureMaxMb?: number
  mediaVoiceMaxMb?: number
  mediaVideoMaxMb?: number
  /** Real adapters with a stand-in network, instead of the rehearsal. */
  outside?: { ai: AiPorts; nextCallback: () => Request | null }
}

/** All of Anvaya with a real database and router. Only outside services are fake. */
export async function createWorld({
  db: given,
  dailyLimitPaise = 7500,
  outside,
  ...limits
}: WorldOptions = {}): Promise<World> {
  const db = given ?? (await createTestDatabase())
  const queries: string[] = []
  const problems: unknown[] = []
  const files = createStorage()
  const ai = createFakeAi()
  const judge = giveJudge(ai)
  const email = createFakeEmail()
  const signIn = createFakeSignIn()
  const working: Promise<void>[] = []
  const settings = {
    ...limits,
    webOrigin: WEB_ORIGIN,
    report: (error: unknown) => problems.push(error),
    dailyLimitPaise,
    background: (work: Promise<void>) => working.push(work),
  }
  const ports = { database: asPort(db, queries), signIn, files, ai: outside?.ai ?? ai, email }
  let { app, tick } = createAnvaya(ports, settings)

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
    const { call, cookie } = openBrowser({ send: (request) => app.request(request), linkUrl })
    cookies.set(call, cookie)
    return call
  }

  return {
    db,
    queries,
    restart: () => {
      ;({ app, tick } = createAnvaya(ports, settings))
    },
    problems,
    browser,
    cookieOf: (call) => cookies.get(call)?.() ?? '',
    ai,
    judge,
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

function asPort(db: PGlite | Transaction, queries: string[]): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) => {
      queries.push(sql)
      return (await db.query<Row>(sql, [...params])).rows
    },
    transaction: (work) =>
      'transaction' in db ? db.transaction((tx) => work(asPort(tx, queries))) : work(asPort(db, queries)),
  }
}
