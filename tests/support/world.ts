import type { PGlite, Transaction } from '@electric-sql/pglite'
import { expect } from 'vitest'
import { createAnvaya } from '../../api/src/anvaya'
import {
  createFakeAi,
  createFakeCopies,
  createFakeEmail,
  createFakeSafety,
  createFakeSignIn,
} from '../../api/src/integrations/fake'
import type { FakeAi, FakeCopies, FakeEmail, FakeSafety, FakeSignIn } from '../../api/src/integrations/fake'
import type { AiPorts, DatabasePort, EmailPort, SignInPort } from '../../api/src/integrations/ports'
import type { Call } from '../../web/src/api/client'
import type { PutFile } from '../../web/src/recording/outbox'
import { V1, WEB_ORIGIN } from './api'
import { openBrowser } from './browser'
import { createTestDatabase } from './database'
import { LINK_SECRET } from './live'
import { giveHelper } from './helper'
import type { GivenHelper } from './helper'
import { giveJudge } from './judge'
import type { Judgement } from './judge'
import type { CleanUpReport, Housekeeper, Keep } from './housekeeping'
import { createStorage } from './storage'
import type { Storage } from './storage'

export interface World {
  db: PGlite
  /** Every query the backend has sent, in order. */
  queries: string[]
  /** Runs before each of the backend's queries. Throwing here is a database that can't be reached. */
  beforeQuery: (sql: string) => void | Promise<void>
  /** How many rows each change touched at once: one number for every transaction, and every query outside one. */
  changed: number[]
  /** Starts a second copy of the backend, as a new release does. Browsers reach that one from now on. */
  restart: () => void
  /** Unexpected errors. A passing use case leaves this empty. */
  problems: unknown[]
  /** A new browser with no cookies. Everybody is at the same address unless a test says where. */
  browser: (linkUrl?: string, address?: string) => Call
  /** The cookie a browser holds now, as a thief might copy it. */
  cookieOf: (browser: Call) => string
  /** A raw request, for trying what the web client would never do. */
  send: (method: string, path: string, headers: Record<string, string>, body?: string) => Promise<Response>
  /** What a phone does with an upload link. Without a file, it sends a small recording of the promised type. */
  upload: Storage['receive']
  /** The same, as the outbox sees it. */
  put: PutFile
  ai: FakeAi
  /** Decides whether a story can become a show. */
  judge: { says: Judgement }
  /** Hears what a test wants said to the voice helper. */
  helper: GivenHelper
  /** Looks at what is about to be shared. Thinks everything is fine, but for planted marks. */
  safety: FakeSafety
  /** Smaller copies of pictures, and stills of films. */
  copies: FakeCopies
  /** Starts again with other settings, as a new release does. `admins` are the ids of people. */
  change: (settings: WorldOptions & { admins?: string[] }) => void
  /** Looks again at a few things, as every night. */
  audit: () => Promise<Audited>
  email: FakeEmail
  files: Storage
  signIn: FakeSignIn
  /** Delivers a message from an outside service, and gives back the status. */
  receive: (message: Request) => Promise<number>
  /** Lets every background step finish, including the speech service calling back. */
  settle: () => Promise<void>
  /** The regular catch-up, as if a few minutes had passed. */
  tick: () => Promise<void>
  /** The same, without waiting for anything that was started before. */
  tickAlone: () => Promise<void>
  /** Clears up as the nightly run does, or only shows what would go. */
  cleanUp: (input?: { confirm: boolean; batch?: number }) => Promise<CleanUpReport>
  /** Removes everything there is. */
  wipe: (input: { appName: string }) => Promise<void>
}

/** What a night's audit says of itself. Only numbers. */
export interface Audited {
  looked: number
  closed: number
  paise: number
  /** How admins decided, for choosing thresholds: the category, and how sure the first look was in tenths. */
  decisions: { about: string; sure: number; opened: number; keptClosed: number }[]
}

export interface WorldOptions {
  /** What looking at things may cost in a day, for everybody and for one person. Apart from `dailyLimitPaise`. */
  safetyDailyLimitPaise?: number
  safetyPersonDailyPaise?: number
  /** What the nightly audit may cost, and what share of everything it looks at by chance. */
  safetyAuditPaise?: number
  safetyAuditPercent?: number
  /** How long sharing waits for the first look before it answers `checking`. */
  safetyWaitMs?: number
  /** Which rules things are checked by. */
  safetyVersion?: number
  /** False is HELPER=off. */
  hasHelper?: boolean
  /** A database with something in it already. Otherwise an empty one. */
  db?: PGlite
  /** Another way to the same database. Otherwise directly. */
  database?: DatabasePort
  /** Another email service, instead of the rehearsal. Null is EMAIL=off: nobody sends any. */
  email?: EmailPort | null
  /** Another sign-in service, instead of the rehearsal. */
  signIn?: SignInPort
  /** What links and the counting of tries are made with. */
  linkSecret?: string
  dailyLimitPaise?: number
  /** How many new accounts all of Anvaya can have in a day. */
  newAccountsDailyMax?: number
  /** How many of them can come from one network. */
  newAccountsNetworkMax?: number
  /** How many things one person can say to the voice helper in a day. */
  helperDailyMax?: number
  /** How many people a circle holds, and how many of them can be core members. */
  circlePeopleMax?: number
  circleCoreMax?: number
  /** The biggest file of each kind, in MB. */
  mediaPictureMaxMb?: number
  mediaVoiceMaxMb?: number
  mediaVideoMaxMb?: number
  /** What stands on our shelf, instead of the real tales. */
  tales?: { id: string; texts: Partial<Record<string, { title: string; text: string }>> }[]
  /** How long things are kept, in days. */
  keep?: Partial<Keep>
  /** Real adapters with a stand-in network, instead of the rehearsal. */
  outside?: { ai: AiPorts; nextCallback: () => Request | null }
}

/** All of Anvaya with a real database and router. Only outside services are fake. */
export async function createWorld({
  db: given,
  database,
  signIn: otherSignIn,
  email: otherEmail,
  dailyLimitPaise = 7500,
  hasHelper = true,
  outside,
  ...chosen
}: WorldOptions = {}): Promise<World> {
  const db = given ?? (await createTestDatabase())
  const queries: string[] = []
  const changed: number[] = []
  const problems: unknown[] = []
  const files = createStorage()
  const ai = createFakeAi()
  const judge = giveJudge(ai)
  const helper = giveHelper(ai, hasHelper)
  const email = createFakeEmail()
  const signIn = createFakeSignIn()
  const safety = createFakeSafety()
  const copies = createFakeCopies(files)
  const working: Promise<void>[] = []
  const settings = {
    linkSecret: LINK_SECRET,
    ...chosen,
    webOrigin: WEB_ORIGIN,
    report: (error: unknown) => problems.push(error),
    dailyLimitPaise,
    admins: [] as string[],
    background: (work: Promise<void>) => working.push(work),
  }
  const ports = {
    database:
      database ??
      asPort(
        db,
        (sql) => {
          queries.push(sql)
          return world.beforeQuery(sql)
        },
        changed,
      ),
    signIn: otherSignIn ?? signIn,
    files,
    safety,
    copies,
    ai: outside?.ai ?? ai,
    email: otherEmail === undefined ? email : (otherEmail as unknown as EmailPort),
  }
  let anvaya = createAnvaya(ports, settings) as Housekeeper

  const settle = async () => {
    for (;;) {
      await Promise.all(working.splice(0))
      const callback = (outside ?? ai).nextCallback()
      if (callback) await anvaya.app.request(callback)
      else if (working.length === 0) return
    }
  }

  const cookies = new Map<Call, () => string>()
  const browser: World['browser'] = (linkUrl, address = '203.0.113.7') => {
    const { call, cookie } = openBrowser({
      send: (request) => {
        // Cloudflare adds this one itself, whatever anybody sent.
        request.headers.set('cf-connecting-ip', address)
        return anvaya.app.request(request)
      },
      linkUrl,
    })
    cookies.set(call, cookie)
    return call
  }

  const world: World = {
    db,
    queries,
    beforeQuery: () => undefined,
    changed,
    restart: () => {
      anvaya = createAnvaya(ports, settings)
    },
    problems,
    browser,
    cookieOf: (call) => cookies.get(call)?.() ?? '',
    ai,
    judge,
    helper,
    safety,
    copies,
    change: (other) => {
      Object.assign(settings, other)
      world.restart()
    },
    audit: async () => {
      expect(anvaya, 'audit from createAnvaya').toHaveProperty('audit')
      const audited = await (anvaya as unknown as { audit: () => Promise<Audited> }).audit()
      await settle()
      return audited
    },
    email,
    files,
    signIn,
    settle,
    receive: async (message) => (await anvaya.app.request(message)).status,
    tick: async () => {
      await anvaya.tick()
      await settle()
    },
    tickAlone: () => anvaya.tick(),
    cleanUp: async (input = { confirm: true }) => {
      expect(anvaya.cleanUp, 'cleanUp from createAnvaya').toBeTypeOf('function')
      const report = await anvaya.cleanUp(input)
      await settle()
      return report
    },
    wipe: async (input) => {
      expect(anvaya.wipe, 'wipe from createAnvaya').toBeTypeOf('function')
      await anvaya.wipe(input)
      await settle()
    },
    send: async (method, path, headers, body = '') =>
      anvaya.app.request(V1 + path, {
        method,
        headers: { origin: WEB_ORIGIN, ...headers },
        ...(body === '' ? {} : { body }),
      }),
    upload: files.receive,
    put: (url) => {
      files.receive(url)
      return Promise.resolve(true)
    },
  }
  return world
}

type Note = (sql: string) => void | Promise<void>

/** `changed` gets the size of each change: a whole transaction, or a query on its own. */
function asPort(db: PGlite | Transaction, note: Note, changed: number[]): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) => {
      await note(sql)
      const { rows, affectedRows = 0 } = await db.query<Row>(sql, [...params])
      if (!/^\s*select/i.test(sql)) changed.push(affectedRows)
      return rows
    },
    transaction: async (work) => {
      if (!('transaction' in db)) return work(asPort(db, note, changed))
      const inside: number[] = []
      const result = await db.transaction((tx) => work(asPort(tx, note, inside)))
      changed.push(inside.reduce((sum, rows) => sum + rows, 0))
      return result
    },
  }
}
