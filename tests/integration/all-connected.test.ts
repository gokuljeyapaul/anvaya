import { PGlite } from '@electric-sql/pglite'
import { afterAll, expect, it, vi } from 'vitest'
import { chooseProviders } from '../../api/src/choose-providers'
import { createTestDatabase } from '../support/database'
import { startsPoolers } from '../support/pooler'
import { createStandInR2, R2, R2_SETTINGS } from '../support/r2'
import { createStandInSupabase, SUPABASE_SETTINGS } from '../support/supabase'

const SLOW = 30_000
const REAL = { DATABASE: 'supabase', FILES: 'r2', SIGN_IN: 'supabase', ...R2_SETTINGS, ...SUPABASE_SETTINGS }
const startPooler = startsPoolers()
const closing: (() => Promise<void>)[] = []
afterAll(() => Promise.all(closing.map((close) => close())))

async function connect(db: PGlite) {
  const pooler = await startPooler(db)
  const [r2, supabase] = [createStandInR2(), createStandInSupabase()]
  const send: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    return url.includes('r2.cloudflarestorage.com') ? r2.send(input, init) : supabase.send(input, init)
  }
  // Nothing may slip past the stand-ins.
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Asked the network'))
  const settings = { ...REAL, DATABASE_URL: pooler.url(), DATABASE_CA: pooler.certificate }
  const providers = await chooseProviders(settings, send)
  closing.push(providers.close)
  return { providers, r2, supabase, pooler, network }
}

it(
  'settings alone choose the real database, files and sign-in',
  async () => {
    const { providers, r2, supabase, pooler, network } = await connect(await createTestDatabase())
    const details = { email: 'meera@example.com', password: 'coffee-before-dawn' }
    const made = await providers.signIn.signUp(details)
    expect(await providers.signIn.loginFor(made?.sessionToken ?? '')).toEqual({ loginId: made?.loginId })
    expect(supabase.logins).toHaveLength(1)
    await providers.files.write({ path: 'a/b', content: new ArrayBuffer(3), contentType: 'image/jpeg' })
    expect([...r2.kept.keys()]).toEqual(['a/b'])
    const { url } = await providers.files.playLink('a/b')
    expect(url).toContain(new URL(R2.endpoint).host)
    expect(await providers.database.query('select 1 as one')).toEqual([{ one: 1 }])
    expect(pooler.queries.length).toBeGreaterThan(2)
    expect(network).not.toHaveBeenCalled()
    network.mockRestore()
  },
  SLOW,
)

it(
  'never changes the tables just by starting: only npm run migrate does',
  async () => {
    const db = new PGlite()
    const { providers, network } = await connect(db)
    await providers.database.query('select 1')
    const { rows } = await db.query(
      `select nspname, relname from pg_class join pg_namespace on pg_namespace.oid = relnamespace
        where relkind = 'r' and nspname not in ('pg_catalog', 'information_schema')`,
    )
    expect(rows).toEqual([])
    network.mockRestore()
  },
  SLOW,
)
