import { describe, expect, it } from 'vitest'
import { keepsTheDatabasePromise } from '../support/database-contract'
import { reachesDatabases } from '../support/supabase-database'
import { realDatabase } from './support/database'
import { encrypted } from './support/encrypted'

const real = realDatabase()
const server = encrypted(() => real().url)
const reach = reachesDatabases()
const open = async () => (await reach(server().url, server().certificate)).database

describe('a real Postgres over the network', () => {
  keepsTheDatabasePromise(open)

  it('shows nobody what a transaction has not finished', async () => {
    const [writer, reader] = [await open(), await open()]
    const names = () => reader.query(`select name from circle where name = 'Neighbours'`)
    await writer.transaction(async (tx) => {
      await tx.query(`insert into circle (name) values ('Neighbours')`)
      expect(await names()).toEqual([])
      expect(await tx.query(`select name from circle where name = 'Neighbours'`)).toHaveLength(1)
    })
    expect(await names()).toHaveLength(1)
  })

  it('keeps each of many transactions on a connection of its own', async () => {
    const db = await open()
    const seen = await Promise.all(
      Array.from({ length: 30 }, () =>
        db.transaction(async (tx) => {
          const now = async () => (await tx.query<{ id: string }>('select pg_current_xact_id()::text as id'))[0]?.id
          return [await now(), await now()]
        }),
      ),
    )
    for (const [first, second] of seen) expect(second).toBe(first)
    expect(new Set(seen.map(([id]) => id)).size).toBe(30)
  })

  it('has every connection back after transactions that failed', async () => {
    const { pool } = real()
    const db = await open()
    const waiting = `select 1 from pg_stat_activity where datname = current_database() and state like 'idle in transaction%'`
    await Promise.allSettled(
      Array.from({ length: 30 }, (_, i) =>
        db.transaction((tx) => (i % 2 === 0 ? tx.query('select nothing') : Promise.reject(new Error('No')))),
      ),
    )
    expect((await pool.query(waiting)).rows).toEqual([])
  })
})
