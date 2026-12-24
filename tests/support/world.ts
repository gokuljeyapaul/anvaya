import type { PGlite, Transaction } from '@electric-sql/pglite'
import { createAnvaya } from '../../api/src/anvaya'
import { createFakeFiles, createFakeSignIn } from '../../api/src/integrations/fake'
import type { DatabasePort } from '../../api/src/integrations/ports'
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
  /** A raw request, for trying what the web client would never do. */
  send: (method: string, path: string, headers: Record<string, string>) => Promise<Response>
  /** What a phone does with an upload link. */
  upload: (uploadUrl: string) => void
  /** The same, as the outbox sees it. */
  put: PutFile
}

/** All of Anvaya with a real database and router. Only outside services are fake. */
export async function createWorld(): Promise<World> {
  const db = await createTestDatabase()
  const problems: unknown[] = []
  const files = createFakeFiles()
  const app = createAnvaya(
    { database: asPort(db), signIn: createFakeSignIn(), files },
    { webOrigin: WEB_ORIGIN, report: (error) => problems.push(error) },
  )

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
    return createClient({ baseUrl: 'https://api.anvaya.test', linkToken, fetch: send })
  }

  return {
    db,
    problems,
    browser,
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
