import { randomBytes } from 'node:crypto'
import { Pool } from 'pg'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { relativeIn } from '../support/circles'
import { CLOUDFLARE, standInCloudflare } from '../support/cloudflare-api'
import { closeAccount, closeCircle } from '../support/closing'
import { handedOver, leaveView, seeStories } from '../support/children'
import { aFamily, whatTheySee } from '../support/family'
import { has, writeTo } from '../support/letters'
import { makeCertificate } from '../support/certificates'
import { ARJUN, must } from '../support/people'
import { askFor, seeReading } from '../support/readings'
import { copyRepository } from '../support/terminal'
import { SUPABASE, SUPABASE_SETTINGS } from '../support/supabase'
import { temporaryFolders } from '../support/temporary'
import { jobsOf, readWorkflow, runJob } from '../support/workflow'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { APP_ROLE, endsQuietly, realDatabase, transaction } from './support/database'

/**
 * If somebody ever finds a way to run their own SQL through the live app, this login decides what they can do with it.
 */
const database = realDatabase()
const NOT_ALLOWED = '42501'
const SLOW = 90_000
const newFolder = temporaryFolders()

/** Set up as the workflow does it, against this database. Gives back the password that only Hyperdrive gets. */
async function setUp(): Promise<string> {
  const [folder, house] = [await newFolder(), await newFolder()]
  const cloudflare = standInCloudflare(folder)
  await copyRepository(house, '')
  await cloudflare.begin({ password: 'the-owners-password', supabaseKey: SUPABASE.secretKey })
  const secrets: Record<string, string> = {
    CLOUDFLARE_SETUP_TOKEN: CLOUDFLARE.token,
    CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account,
    DATABASE_URL: 'postgresql://postgres.madeupproject:the-owners-password@pooler.supabase.com:6543/postgres',
    DATABASE_CA: makeCertificate('root.example.com').cert,
    ...SUPABASE_SETTINGS,
  }
  const workflow = await readWorkflow('set-up.yml')
  const [job = {}] = jobsOf(workflow)
  const { PATH = '', HOME = '' } = process.env
  const env = { PATH: await cloudflare.psqlIn(PATH), HOME, ...cloudflare.env }
  const secret = (name: string) => secrets[name] ?? ''
  const { code, output } = runJob(workflow, job, { event: 'workflow_dispatch', secret }, house, env)
  expect(code, output).toBe(0)
  const told = await cloudflare.told()
  expect(told, 'what the database was told').toHaveLength(1)
  for (const { sql } of told) await database().pool.query(sql)
  const sent = (await cloudflare.asked()).map(
    (one) => (one.sent as { origin?: { password?: string } } | undefined)?.origin,
  )
  return sent.findLast((origin) => origin?.password !== undefined)?.password ?? ''
}

describe("the live app's own login", () => {
  let app: Pool | undefined
  let end: (() => Promise<void>) | undefined
  let password = ''

  beforeAll(async () => {
    const { pool, url } = database()
    // As it is at Supabase: the sign-in service keeps its own tables beside ours.
    await pool.query(`create schema if not exists auth; create table auth.users (id uuid, email text, encrypted_password text);
      insert into auth.users values (gen_random_uuid(), 'appa@example.com', 'a-hash');
      create schema building; create table building.migration (name text primary key, fingerprint text not null)`)
    const { rows } = await pool.query('select 1 from pg_roles where rolname = $1', [APP_ROLE])
    if (rows.length === 0) return
    password = await setUp()
    const mine = new URL(url)
    mine.username = APP_ROLE
    mine.password = encodeURIComponent(password)
    app = new Pool({ connectionString: mine.href, max: 5 })
    end = endsQuietly(app)
  }, SLOW)
  afterAll(async () => {
    await end?.()
  })
  const signedIn = (): Pool => {
    expect(app, `a role called ${APP_ROLE}, made by a migration`).toBeDefined()
    if (!app) throw new Error('Unreachable')
    return app
  }
  const codeOf = async (sql: string): Promise<string> => {
    const client = await signedIn().connect()
    try {
      await client.query('begin')
      await client.query(sql)
      return 'it worked'
    } catch (error) {
      return (error as { code?: string }).code ?? String(error)
    } finally {
      await client.query('rollback')
      client.release()
    }
  }

  it('is one that Set up gave a password, and that has no power of its own', async () => {
    const { rows } = await signedIn().query(
      `select current_user as who, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolreplication, rolcanlogin
         from pg_roles where rolname = current_user`,
    )
    expect(rows).toEqual([
      {
        who: APP_ROLE,
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
        rolbypassrls: false,
        rolreplication: false,
        rolcanlogin: true,
      },
    ])
    const { rows: groups } = await signedIn().query(
      'select 1 from pg_auth_members where member = (select oid from pg_roles where rolname = $1)',
      [APP_ROLE],
    )
    expect(groups).toEqual([])
  })

  it('may read and change what is in every table of the app, and nothing more', async () => {
    const may = (what: string) => `has_table_privilege('${APP_ROLE}', oid, '${what}')`
    const app = signedIn()
    const { rows } = await app.query<Record<string, unknown> & { name: string }>(
      `select relname as name, relrowsecurity as secured,
              ${may('select')} and ${may('insert')} and ${may('update')} and ${may('delete')} as used,
              ${may('truncate')} or ${may('references')} or ${may('trigger')} as more,
              (select coalesce(json_agg(json_build_object('to', policy.roles, 'for', cmd, 'if', qual, 'new', with_check)), '[]')
                 from pg_policies policy where schemaname = 'public' and tablename = relname) as policies
         from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') order by 1`,
    )
    expect(rows.length).toBeGreaterThan(40)
    for (const { name, ...table } of rows) {
      expect({ name, ...table }).toEqual({
        name,
        secured: true,
        // What admins did can only be added to and read. "admins-at-once" tries the rest.
        used: name !== 'admin_record',
        more: false,
        policies: [
          {
            to: [APP_ROLE],
            for: 'ALL',
            if: 'true',
            new: expect.toSatisfy((now) => now === null || now === 'true') as unknown,
          },
        ],
      })
    }
  })

  it.each([
    ['read the sign-in tables', 'select * from auth.users'],
    ['change a password there', `update auth.users set encrypted_password = 'mine'`],
    ['say that a migration has run', `insert into building.migration values ('9999_mine.sql', 'x')`],
    ['make a table', 'create table mine (id int)'],
    ['make a schema', 'create schema mine'],
    ['change a table', 'alter table person add column mine text'],
    ['switch off row security', 'alter table person disable row level security'],
    ['change a policy', `create policy mine on person using (true)`],
    ['drop a table', 'drop table spending'],
    ['empty a table', 'truncate spending'],
    ['switch off what guards an original', 'alter table turn disable trigger all'],
    ['skip every trigger', 'set session_replication_role = replica'],
    [
      'change a function',
      `create or replace function keep_original() returns trigger language plpgsql as $$ begin return new; end $$`,
    ],
    ['give somebody else its rights', 'grant select on person to public'],
    ['make another login', 'create role mine login'],
    ['give itself more', `alter role ${APP_ROLE} createrole`],
    ['become the owner', 'set role postgres'],
    ['run a program', `copy person to program 'cat'`],
    ['read a file of the server', `copy person from '/etc/hostname'`],
    ['read the passwords of the database', 'select * from pg_authid'],
  ])('cannot %s', async (_what, sql) => {
    const code = await codeOf(sql)
    // Granting what one may not grant is only a warning, so for that one it is what comes of it that counts.
    if (sql.startsWith('grant')) {
      const { rows } = await signedIn().query(`select has_table_privilege('public', 'person', 'select') as may`)
      expect(rows).toEqual([{ may: false }])
    } else expect(code).toBe(NOT_ALLOWED)
  })

  it('finds no function that works with the rights of the owner', async () => {
    const { rows } = await signedIn().query(
      `select proname from pg_proc where prosecdef and pronamespace = 'public'::regnamespace`,
    )
    expect(rows).toEqual([])
  })

  it('is the only one that sees a row, even when another login is given the tables by mistake', async () => {
    signedIn()
    const { pool } = database()
    const other = `anvaya_other_${randomBytes(6).toString('hex')}`
    await pool.query(`insert into person (name, language) values ('Kamala', 'ta-IN')`)
    await pool.query(
      `create role ${other}; grant usage on schema public to ${other}; grant all on all tables in schema public to ${other}`,
    )
    try {
      const seen = await transaction(pool, async (tx) => {
        await tx.query(`set local role ${other}`)
        return tx.query('select 1 from person')
      })
      expect(seen).toEqual([])
    } finally {
      await pool.query(`drop owned by ${other}; drop role ${other}`)
    }
  })

  describe('is enough for a family', () => {
    let world: World

    beforeEach(async () => {
      const { pool } = database()
      signedIn()
      const db = {
        query: async (sql: string, params?: unknown[]) => ({ rows: (await pool.query(sql, params)).rows as unknown[] }),
        exec: (sql: string) => pool.query(sql),
      } as unknown as PGlite
      await pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ') || ' cascade'
        from pg_tables where schemaname = 'public'); end $$`)
      world = await createWorld({ db, database: asPort(signedIn()) })
    })
    afterEach(async () => {
      await world.settle()
      expect(world.problems).toEqual([])
    })

    it('to tell, share, write, close what they no longer want, and be cleaned up after', async () => {
      const family = await aFamily(world)
      expect(await whatTheySee(world, family)).toContain('The beach at last')
      must(await writeTo(family.arjun, family.circle, family.meera, 'The mangoes came'))
      expect((await has(family.meera.call)).letters).toEqual(['The mangoes came'])
      const kavya = await relativeIn(world, family.circle, 'Kavya')
      const { id } = must(
        await askFor(kavya.call, family.circle, { what: { kind: 'story', turnId: family.storyId }, language: 'ta-IN' }),
      )
      await world.settle()
      expect(must(await seeReading(kavya.call, id)).status).not.toBe('failed')
      await world.tick()
      await world.cleanUp()
      must(await closeCircle(family.arjun, family.circle, family.circle.name))
      must(await closeCircle(family.arjun, family.cousins, family.cousins.name))
      must(await closeAccount(family.arjun, { password: ARJUN.password }))
      await world.settle()
    }, 30_000)

    it('to hand a phone to a child', async () => {
      const { phone } = await handedOver(world)
      expect(must(await seeStories(phone)).items).toHaveLength(1)
      expect((await leaveView(phone, { password: 'wrong' })).ok).toBe(false)
    }, 30_000)
  })

  // The last one, because everything above signs in with the first password.
  it(
    'has a new password each time, and the old one opens nothing',
    async () => {
      const old = new URL(database().url)
      old.username = APP_ROLE
      old.password = encodeURIComponent(password)
      signedIn()
      expect(password.length).toBeGreaterThanOrEqual(32)
      const next = await setUp()
      expect(next).not.toBe(password)
      const late = new Pool({ connectionString: old.href, max: 1 })
      await expect(late.query('select 1')).rejects.toMatchObject({ code: '28P01' })
      await late.end()
    },
    SLOW,
  )
})

function asPort(pool: Pool): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) =>
      (await pool.query(sql, [...params])).rows as Row[],
    transaction: (work) => transaction(pool, work),
  }
}
