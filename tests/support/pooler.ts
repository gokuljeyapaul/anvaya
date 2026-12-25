import { createServer } from 'node:net'
import type { AddressInfo, Socket } from 'node:net'
import { TLSSocket } from 'node:tls'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll } from 'vitest'
import { makeCertificate } from './certificates'
import type { Certificate } from './certificates'
import {
  ASKS_PASSWORD,
  createReader,
  isIdleAfter,
  message,
  refusal,
  SSL_REQUEST,
  textsIn,
  WELCOME,
} from './postgres-messages'

export const DATABASE_PASSWORD = 'coconut-husk-1974'
const USER = 'postgres.madeupproject'

export interface Pooler {
  db: PGlite
  /** As the setting DATABASE_URL, with this at the end. */
  url: (end?: string, password?: string) => string
  /** What vouches for this server. */
  certificate: string
  /** Every query, in order. */
  queries: string[]
  /** Statements somebody gave a name. A pooler loses those between two transactions. */
  named: string[]
  /** How many are connected now, and the most there ever were. */
  open: () => number
  most: () => number
  /** Everything a server learns before it has shown who it is. */
  toldTooEarly: string[]
  /** The next query that has this in it ends its connection instead of being answered. */
  breakOn: (text: string | null) => void
  /** Answers the query that has this in it, and ends the connection at the one after it. */
  breakAfter: (text: string) => void
  /** Ends every connection, as a restart of the database does. */
  dropAll: () => void
}

/**
 * Encrypted Postgres behind a pooler that shares one connection: nothing outlives a transaction.
 * `plain` is how a Worker reaches Hyperdrive, inside Cloudflare. Hyperdrive itself does the encrypting.
 */
export function startsPoolers(): (db: PGlite, certificate?: Certificate | 'plain') => Promise<Pooler> {
  const closing: (() => Promise<void>)[] = []
  afterAll(() => Promise.all(closing.map((close) => close())))
  return async (db, certificate = makeCertificate('localhost')) => {
    const { pooler, close } = await startPooler(db, certificate)
    closing.push(close)
    return pooler
  }
}

async function startPooler(db: PGlite, certificate: Certificate | 'plain') {
  await db.waitReady
  const sockets = new Set<Socket>()
  const [queries, named, toldTooEarly]: [string[], string[], string[]] = [[], [], []]
  let [breaking, breakingAfter, most]: [string | null, string | null, number] = [null, null, 0]

  function serve(socket: Socket): void {
    const reader = createReader()
    let phase: 'hello' | 'password' | 'ready' = 'hello'
    let giveBack: (() => void) | null = null
    let working: Promise<void> = Promise.resolve()

    const take = async () => {
      if (giveBack) return
      await new Promise<void>((taken) => {
        void db.runExclusive(
          () =>
            new Promise<void>((resolve) => {
              giveBack = resolve
              taken()
            }),
        )
      })
    }
    const release = async () => {
      if (!giveBack) return
      const done = giveBack
      await db.execProtocolRaw(message('Q', 'discard all'))
      giveBack = null
      done()
    }
    function greet(whole: Buffer): void {
      if (phase === 'hello') {
        phase = 'password'
        socket.write(ASKS_PASSWORD)
        return
      }
      if (textsIn(whole)[0] !== DATABASE_PASSWORD) {
        socket.end(refusal('28P01', `password authentication failed for user "${USER}"`))
        return
      }
      phase = 'ready'
      socket.write(WELCOME)
    }
    /** True when this query is where the connection ends. */
    function breaksAt(text: string): boolean {
      if (text === '') return false
      if (breaking !== null && `${text} `.includes(breaking)) {
        breaking = null
        return true
      }
      if (breakingAfter !== null && text.includes(breakingAfter)) {
        breakingAfter = null
        // Every query has this in it.
        breaking = ' '
      }
      return false
    }
    async function answer(whole: Buffer): Promise<void> {
      if (phase !== 'ready') {
        greet(whole)
        return
      }
      const type = String.fromCharCode(whole[0] ?? 0)
      if (type === 'X' || breaksAt(queryIn(type, whole))) return void socket.destroy()
      await take()
      const said = await db.execProtocolRaw(whole)
      if (!socket.destroyed) socket.write(said)
      if (isIdleAfter(said)) await release()
    }
    function queryIn(type: string, whole: Buffer): string {
      const [first = '', second = ''] = textsIn(whole)
      if (type !== 'Q' && type !== 'P') return ''
      if (type === 'P' && first !== '') named.push(first)
      const text = type === 'Q' ? first : second
      queries.push(text)
      return text
    }

    socket.on('data', (bytes: Buffer) => {
      reader.add(bytes)
      for (let whole = reader.next(phase !== 'hello'); whole; whole = reader.next(true)) {
        const next = whole
        working = working.then(() => answer(next))
        // The first answer decides how the next message is read, and nobody sends more before it.
        if (phase === 'hello') break
      }
    })
    socket.on('error', () => undefined)
    socket.on('close', () => {
      working = working.then(async () => {
        if (giveBack) await db.execProtocolRaw(message('Q', 'rollback'))
        await release()
      })
    })
  }

  const server = createServer((plain) => {
    sockets.add(plain)
    most = Math.max(most, sockets.size)
    plain.on('close', () => sockets.delete(plain)).on('error', () => undefined)
    if (certificate === 'plain') {
      serve(plain)
      return
    }
    plain.once('data', (first: Buffer) => {
      if (first.length !== 8 || first.readInt32BE(4) !== SSL_REQUEST) {
        toldTooEarly.push(first.toString('utf8'))
        plain.destroy()
        return
      }
      plain.write('S')
      serve(new TLSSocket(plain, { isServer: true, ...certificate }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const dropAll = () => {
    for (const socket of sockets) socket.destroy()
  }

  const pooler: Pooler = {
    db,
    url: (end = '', password = DATABASE_PASSWORD) =>
      `postgresql://${USER}:${password}@localhost:${String(port)}/postgres${end}`,
    certificate: certificate === 'plain' ? '' : certificate.cert,
    queries,
    named,
    open: () => sockets.size,
    most: () => most,
    toldTooEarly,
    breakOn: (text) => (breaking = text),
    breakAfter: (text) => (breakingAfter = text),
    dropAll,
  }
  const close = async () => {
    dropAll()
    await new Promise((resolve) => server.close(resolve))
  }
  return { pooler, close }
}
