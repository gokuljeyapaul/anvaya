import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Pool } from 'pg'
import type { PoolClient } from 'pg'
import { afterAll, beforeAll, expect, vi } from 'vitest'
import type { DatabasePort } from '../../../api/src/integrations/ports'

const MIGRATIONS = fileURLToPath(new URL('../../../db/migrations', import.meta.url))
const THIS_MACHINE = ['localhost', '127.0.0.1', '[::1]']

/** Where Postgres is. Never quietly nowhere, and never a server that could hold a real family. */
export function serverIn(settings: Record<string, string | undefined>): URL {
  const given = settings.POSTGRES_URL ?? ''
  if (given === '') throw new Error('Set POSTGRES_URL to a Postgres on this machine, or these tests prove nothing.')
  if (!URL.canParse(given)) throw new Error('POSTGRES_URL is not an address.')
  const url = new URL(given)
  // A host in the search part would win over the one we checked.
  if (!THIS_MACHINE.includes(url.hostname) || url.search !== '') {
    throw new Error('POSTGRES_URL must be on this machine, with nothing after the name of the database.')
  }
  return url
}

/** The live app's own login, which can use the tables and nothing else. */
export const APP_ROLE = 'anvaya_app'

export interface RealDatabase {
  /** As the owner, who may do anything. */
  pool: Pool
  url: URL
  /** As the live app, so every test here also shows that its login can do all it has to. */
  port: DatabasePort
  /** Waits until this many connections are held up by a lock. */
  heldUp: (count: number) => Promise<void>
}

/** A new database for one test file, with every migration unless it should be empty. Dropped afterwards. */
export function realDatabase({ empty = false } = {}): () => RealDatabase {
  let made: RealDatabase | undefined
  let end: (() => Promise<void>) | undefined
  const name = `anvaya_test_${randomUUID().replaceAll('-', '')}`

  beforeAll(async () => {
    await onServer(`create database ${name}`)
    const url = serverIn(process.env)
    url.pathname = `/${name}`
    const pool = new Pool({ connectionString: url.href, max: 20 })
    const app = empty ? pool : new Pool({ connectionString: url.href, max: 20, options: `-c role=${APP_ROLE}` })
    const ends = [...new Set([pool, app])].map(endsQuietly)
    end = async () => {
      for (const one of ends) await one()
    }
    made = { pool, url, port: asPort(app), heldUp: (count) => heldUp(pool, count) }
    if (empty) return
    const files = (await readdir(MIGRATIONS)).filter((file) => file.endsWith('.sql')).toSorted()
    await oneAtATime(async () => {
      for (const file of files) await pool.query(await readFile(join(MIGRATIONS, file), 'utf8'))
    })
    // Every other file may be first.
  }, 120_000)
  afterAll(async () => {
    await end?.()
    // Also when it was made and the rest went wrong.
    await onServer(`drop database if exists ${name} with (force)`)
  })

  return () => {
    if (!made) throw new Error('The database is not there yet')
    return made
  }
}

/**
 * A pool says it has ended before its connections have really closed, so dropping the database may still cut one.
 * That no longer matters. Any error before then does, and stops the run as it always did.
 */
export function endsQuietly(pool: Pool): () => Promise<void> {
  let hasEnded = false
  const listen = (error: Error) => {
    if (!hasEnded) throw error
  }
  pool.on('error', listen)
  pool.on('connect', (client) => client.on('error', listen))
  return async () => {
    await pool.end()
    hasEnded = true
  }
}

/**
 * Migrations also change the app's login, which all databases of a server have in common, and Postgres refuses to change
 * that twice at once. The lock is in the database that every file starts from.
 */
export async function oneAtATime(work: () => Promise<void>): Promise<void> {
  const server = new Pool({ connectionString: serverIn(process.env).href, max: 1 })
  try {
    // Held by the connection, so it ends with it whatever happens.
    await server.query(`select pg_advisory_lock(hashtext('anvaya tests migrate'))`)
    await work()
  } finally {
    await server.end()
  }
}

async function onServer(sql: string): Promise<void> {
  const server = new Pool({ connectionString: serverIn(process.env).href, max: 1 })
  try {
    await server.query(sql)
  } finally {
    await server.end()
  }
}

function heldUp(pool: Pool, count: number): Promise<void> {
  return vi.waitFor(
    async () => {
      const { rows } = await pool.query(
        `select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
      )
      expect(rows.length, 'connections waiting for the lock').toBe(count)
    },
    { timeout: 5000, interval: 20 },
  )
}

function asPort(on: Pool | PoolClient): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) =>
      (await on.query(sql, [...params])).rows as Row[],
    transaction: (work) => (on instanceof Pool ? transaction(on, work) : work(asPort(on))),
  }
}

/** Everything inside happens, or none of it does. */
export async function transaction<T>(pool: Pool, work: (db: DatabasePort) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const result = await work(asPort(client))
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}
