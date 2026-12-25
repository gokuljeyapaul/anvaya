import { Pool } from 'pg'
import type { PoolClient, PoolConfig } from 'pg'
import type { DatabasePort } from '../ports'
import { DatabaseFailed } from './failed'
import { given, shapes } from './values'

/** Supabase's free plan shares its connections between everything we run. */
const MOST_CONNECTIONS = 5
const LONGEST_WAIT_MS = 20_000

export interface SupabaseDatabaseNeeds {
  url: string
  /** What vouches for the server, if it isn't one every computer already trusts. */
  certificate?: string
}

export interface OpenDatabase {
  database: DatabasePort
  close: () => Promise<void>
}

/** Connects only when first asked. Always encrypted, and only to a server that proves who it is. */
export function createSupabaseDatabase({ url, certificate }: SupabaseDatabaseNeeds): OpenDatabase {
  const ssl = { rejectUnauthorized: true, ...(certificate ? { ca: certificate } : {}) }
  return overNetwork(url, { ssl, keepAlive: true })
}

/** Hyperdrive is inside Cloudflare, so there is nothing to encrypt. It checks who the real server is, and we can't. */
export const createHyperdriveDatabase = (url: string): OpenDatabase => overNetwork(url, {})

/**
 * Nothing here may outlive a transaction: a pooler hands the connection to somebody else after each. So no statement
 * gets a name, and nothing is set.
 */
function overNetwork(url: string, options: Pick<PoolConfig, 'ssl' | 'keepAlive'>): OpenDatabase {
  const pool = new Pool({
    ...partsOf(url),
    ...options,
    max: MOST_CONNECTIONS,
    connectionTimeoutMillis: LONGEST_WAIT_MS,
    types: shapes,
  })
  // A connection can drop at any moment. Without somebody listening, that ends the whole program.
  const listen = () => undefined
  pool.on('error', listen).on('connect', (client) => client.on('error', listen))

  const database: DatabasePort = {
    query: (sql, params) => ask(pool, sql, params),
    transaction: (work) => transact(pool, work),
  }
  return { database, close: () => pool.end() }
}

/** Leaves out everything after the `?`: `sslmode` there would switch off checking who the server is. */
function partsOf(url: string): PoolConfig {
  const { hostname, port, username, password, pathname } = new URL(url)
  return {
    host: hostname,
    port: Number(port || 5432),
    user: decodeURIComponent(username),
    password: decodeURIComponent(password),
    database: decodeURIComponent(pathname.slice(1)) || 'postgres',
  }
}

async function ask<Row>(on: Pool | PoolClient, sql: string, params: readonly unknown[] = []): Promise<Row[]> {
  try {
    const { rows } = await (params.length > 0 ? on.query(sql, params.map(given)) : on.query(sql))
    return rows as Row[]
  } catch (error) {
    throw new DatabaseFailed(error)
  }
}

async function transact<T>(pool: Pool, work: (db: DatabasePort) => Promise<T>): Promise<T> {
  const client = await pool.connect().catch((error: unknown) => {
    throw new DatabaseFailed(error)
  })
  const { port, end } = transactionOn(client)
  let isUsable = false
  try {
    await ask(client, 'begin')
    const answer = await work(port)
    await end(() => commit(client))
    isUsable = true
    return answer
  } catch (error) {
    // Closing the connection undoes it too, so a rollback that fails changes nothing about what went wrong.
    isUsable = await end(() => ask(client, 'rollback')).then(
      () => true,
      () => false,
    )
    throw error
  } finally {
    client.release(!isUsable)
  }
}

/** One connection answers one question at a time, and none once its transaction has ended. */
function transactionOn(client: PoolClient) {
  let last: Promise<unknown> = Promise.resolve()
  let hasEnded = false
  function inTurn<T>(next: () => Promise<T>): Promise<T> {
    const mine = last.then(next)
    last = mine.catch(() => undefined)
    return mine
  }

  const port: DatabasePort = {
    query: (sql, params) =>
      hasEnded ? Promise.reject(new Error('This transaction has ended')) : inTurn(() => ask(client, sql, params)),
    transaction: (work) => work(port),
  }
  function end(how: () => Promise<unknown>): Promise<unknown> {
    hasEnded = true
    return inTurn(how)
  }
  return { port, end }
}

/** Postgres answers a commit after a mistake by undoing everything, and doesn't call that an error. */
async function commit(client: PoolClient): Promise<void> {
  let command: string
  try {
    ;({ command } = await client.query('commit'))
  } catch (error) {
    throw new DatabaseFailed(error)
  }
  if (command !== 'COMMIT') throw new Error('Something in this transaction had failed, so none of it was kept')
}
