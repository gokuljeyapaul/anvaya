import type { PGlite, Transaction } from '@electric-sql/pglite'
import { createAnvaya } from '../../api/src/anvaya'
import { createFakeSignIn } from '../../api/src/integrations/fake'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { createClient } from '../../web/src/api/client'
import type { Call } from '../../web/src/api/client'
import { WEB_ORIGIN } from './api'
import { createTestDatabase } from './database'

export interface World {
  db: PGlite
  /** Unexpected errors. A passing use case leaves this empty. */
  problems: unknown[]
  /** A new browser with no cookies. */
  browser: () => Call
  close: () => Promise<void>
}

/** All of Anvaya with a real database and router. Only outside services are fake. */
export async function createWorld(): Promise<World> {
  const db = await createTestDatabase()
  const problems: unknown[] = []
  const app = createAnvaya(
    { database: asPort(db), signIn: createFakeSignIn() },
    { webOrigin: WEB_ORIGIN, report: (error) => problems.push(error) },
  )

  const browser = () => {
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
    return createClient({ baseUrl: 'https://api.anvaya.test', fetch: send })
  }

  return { db, problems, browser, close: () => db.close() }
}

function asPort(db: PGlite | Transaction): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) => (await db.query<Row>(sql, [...params])).rows,
    transaction: (work) => ('transaction' in db ? db.transaction((tx) => work(asPort(tx))) : work(asPort(db))),
  }
}
