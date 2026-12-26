import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeAll, expect, it } from 'vitest'
import { copyRepository, runsScripts } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { oneAtATime, realDatabase } from './support/database'
import { encrypted } from './support/encrypted'

const SLOW = 90_000
const real = realDatabase({ empty: true })
const server = encrypted(() => real().url)
const run = runsScripts()
const newFolder = temporaryFolders()
let house: string

beforeAll(async () => {
  house = await newFolder()
  await copyRepository(house, '')
}, SLOW)

it(
  'three deployments at once run each migration only once, and all of them end well',
  async () => {
    const folder = await newFolder()
    const put = (name: string, sql: string) => writeFile(join(folder, name), sql)
    await put('0001_table.sql', 'select pg_sleep(1); create table seen (what text);')
    await put('0002_first.sql', `select pg_sleep(1); insert into seen values ('first');`)
    await put('0003_second.sql', `insert into seen values ('second');`)
    const { url, certificate } = server()
    const env = { DATABASE: 'supabase', DATABASE_URL: url, DATABASE_CA: certificate, MIGRATIONS_FOLDER: folder }
    const commands = [1, 2, 3].map(() => run(house, 'migrate', env))
    const codes = await Promise.all(commands.map(({ ended }) => ended))
    expect(codes, commands.map(({ output }) => output()).join('\n')).toEqual([0, 0, 0])
    const { rows } = await real().pool.query('select what from seen order by 1')
    expect(rows).toEqual([{ what: 'first' }, { what: 'second' }])
  },
  SLOW,
)

it(
  'the real migrations run on a real Postgres',
  async () => {
    const { url, certificate } = server()
    const { pool } = real()
    await pool.query('drop schema public cascade; create schema public')
    const { rows: schemas } = await pool.query<{ name: string }>(
      `select quote_ident(nspname) as name from pg_namespace
        where nspname not like 'pg\\_%' and nspname not in ('information_schema', 'public')`,
    )
    for (const { name } of schemas) await pool.query(`drop schema ${name} cascade`)
    // Also these change the login that all databases here have in common.
    await oneAtATime(async () => {
      const command = run(house, 'migrate', { DATABASE: 'supabase', DATABASE_URL: url, DATABASE_CA: certificate })
      expect(await command.ended, command.output()).toBe(0)
    })
    const { rows } = await pool.query(`select 1 from pg_tables where schemaname = 'public' and tablename = 'person'`)
    expect(rows).toHaveLength(1)
  },
  SLOW,
)
