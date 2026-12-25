import { cp, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { makeCertificate } from '../support/certificates'
import { createTestDatabase } from '../support/database'
import { DATABASE_PASSWORD, startsPoolers } from '../support/pooler'
import type { Pooler } from '../support/pooler'
import { copyRepository, runsScripts } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'

const SLOW = 90_000
const TABLES = `select tablename as name from pg_tables where schemaname = 'public' order by 1`
const startPooler = startsPoolers()
const run = runsScripts()
const newFolder = temporaryFolders()

describe('npm run migrate', () => {
  let house: string
  let folder: string
  let pooler: Pooler

  beforeAll(async () => {
    house = await newFolder()
    await copyRepository(house, '')
  }, SLOW)
  beforeEach(async () => {
    folder = await newFolder()
    pooler = await startPooler(new PGlite())
  }, SLOW)

  const put = (name: string, sql: string) => writeFile(join(folder, name), sql)
  async function migrate(more: Record<string, string> = {}) {
    const env = { DATABASE: 'supabase', DATABASE_URL: pooler.url(), DATABASE_CA: pooler.certificate }
    const command = run(house, 'migrate', { ...env, ...more })
    const code = await command.ended
    const output = command.output()
    expect(output).not.toContain('Missing script')
    // Anybody may read this, in the open.
    for (const word of [DATABASE_PASSWORD, 'madeupproject', 'localhost:', '127.0.0.1', 'at file://']) {
      expect(output).not.toContain(word)
    }
    return { code, output }
  }
  const mine = () => migrate({ MIGRATIONS_FOLDER: folder })
  const tables = async (db = pooler.db) => (await db.query<{ name: string }>(TABLES)).rows.map(({ name }) => name)

  it(
    'makes everything from nothing, once, and then has nothing to do',
    async () => {
      expect((await migrate()).code).toBe(0)
      const made = await tables()
      expect(made).toEqual(await tables(await createTestDatabase()))
      await pooler.db.query(`insert into person (name, language) values ('Raman', 'ta-IN')`)
      expect((await migrate()).code).toBe(0)
      expect((await pooler.db.query('select name from person')).rows).toEqual([{ name: 'Raman' }])
      expect(pooler.queries.filter((sql) => /\bpg_(?:try_)?advisory_lock\b/i.test(sql))).toEqual([])
    },
    SLOW,
  )

  it(
    'runs only what is new, in the order of the numbers',
    async () => {
      await put('0001_table.sql', `create table seen (at serial, what text); insert into seen (what) values ('one');`)
      await put('0002_seen.sql', `insert into seen (what) values ('two');`)
      expect((await mine()).code).toBe(0)
      await put('0010_later.sql', `insert into seen (what) values ('ten');`)
      await put('0009_before.sql', `insert into seen (what) values ('nine');`)
      const { code, output } = await mine()
      expect(code).toBe(0)
      expect(output).toContain('0009_before.sql')
      expect(output).toContain('0010_later.sql')
      expect(output).not.toContain('0001_table.sql')
      const { rows } = await pooler.db.query('select what from seen order by at')
      expect(rows).toEqual(['one', 'two', 'nine', 'ten'].map((what) => ({ what })))
    },
    SLOW,
  )

  it(
    'stops at the first that fails, with nothing of it left, and goes on from there once it is mended',
    async () => {
      await put('0001_table.sql', 'create table seen (what text unique);')
      await put(
        '0002_broken.sql',
        `create table half (id int); insert into seen values ('paati@example.com'); insert into seen values ('paati@example.com');`,
      )
      await put('0003_after.sql', 'create table after (id int);')
      const { code, output } = await mine()
      expect(code).toBe(1)
      expect(output).toContain('0002_broken.sql')
      expect(output).not.toContain('paati@example.com')
      expect(await tables()).toEqual(['seen'])
      expect((await pooler.db.query('select * from seen')).rows).toEqual([])

      await put('0002_broken.sql', 'create table whole (id int);')
      expect((await mine()).code).toBe(0)
      expect(await tables()).toEqual(['after', 'seen', 'whole'])
    },
    SLOW,
  )

  it(
    'never leaves a file that ran without a note that it did',
    async () => {
      await put('0001_table.sql', 'create table seen (what text);')
      pooler.breakAfter('create table seen')
      expect((await mine()).code).toBe(1)
      expect(await tables()).toEqual([])
      expect((await mine()).code).toBe(0)
      expect(await tables()).toEqual(['seen'])
    },
    SLOW,
  )

  it.each(['changed', 'renamed', 'numbered twice'])(
    'refuses before it does anything when a file was %s',
    async (what) => {
      await put('0001_table.sql', 'create table seen (what text);')
      expect((await mine()).code).toBe(0)
      const other = await newFolder()
      if (what !== 'renamed') await cp(folder, other, { recursive: true })
      folder = other
      if (what === 'changed') await put('0001_table.sql', 'create table seen (what text, more text);')
      if (what === 'renamed') await put('0001_other.sql', 'create table other (what text);')
      if (what === 'numbered twice') await put('0001_twice.sql', 'create table twice (what text);')
      await put('0002_new.sql', 'create table new_one (id int);')
      const { code, output } = await mine()
      expect(code).toBe(1)
      expect(output).toContain('0001_t')
      expect(await tables()).toEqual(['seen'])
    },
    SLOW,
  )

  it(
    'needs only the address of the database, and refuses one it cannot trust',
    async () => {
      const missing = await migrate({ DATABASE_URL: '' })
      expect(missing.code).toBe(1)
      expect(missing.output).toContain('DATABASE_URL')
      for (const DATABASE_CA of [makeCertificate('localhost').cert, '']) {
        expect((await migrate({ DATABASE_CA })).code).toBe(1)
      }
      expect((await migrate({ DATABASE_URL: pooler.url('', 'wrong') })).code).toBe(1)
      expect(pooler.queries).toEqual([])
      expect(await tables()).toEqual([])
    },
    SLOW,
  )
})
