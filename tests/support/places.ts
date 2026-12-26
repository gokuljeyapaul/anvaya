import type { PGlite } from '@electric-sql/pglite'
import { afterEach, expect, vi } from 'vitest'
import { AN_ID_OR_ADDRESS } from './housekeeping'
import { DATABASE_PASSWORD, startsPoolers } from './pooler'
import type { Pooler } from './pooler'
import { built } from './providers'
import type { Settings } from './providers'
import { createStandInR2, R2, R2_SETTINGS } from './r2'
import type { StandInR2 } from './r2'
import { createStandInResend } from './resend'
import { createStandInSarvam } from './sarvam'
import { createStandInSupabase, SUPABASE, SUPABASE_SETTINGS } from './supabase'
import type { StandInSupabase } from './supabase'
import { outsideWith } from './worker'

export const TEST_BUCKET = 'anvaya-staging'
export const PHRASE = 'remove everybody and everything from anvaya'
export const FAMILIES = 'families are here'

/** A database, a sign-in service and a bucket, all made up. */
export interface APlace {
  db: PGlite
  pooler: Pooler
  r2: StandInR2
  supabase: StandInSupabase
  settings: Settings
  /** One run of the command. What it says must be fit for anybody to read. */
  run: (words: string[], more?: Settings) => Promise<{ code: number; said: string }>
  /** How much there is of everything that a person could leave behind. */
  left: () => Promise<{ rows: number; logins: number; files: number }>
}

type Place = (settings: Settings, words: string[], print: (text: string) => void) => Promise<number>

/** The testing place, or with `production` the one where families are. */
export function opensPlaces(): (db: PGlite, kind?: 'testing' | 'production') => Promise<APlace> {
  const startPooler = startsPoolers()
  afterEach(() => vi.unstubAllGlobals())
  return async (db, kind = 'testing') => {
    const bucket = kind === 'testing' ? TEST_BUCKET : R2.bucket
    const [pooler, r2, supabase] = [await startPooler(db), createStandInR2(bucket), createStandInSupabase()]
    const settings: Settings = {
      PLACE: kind,
      RUN: 'one',
      DATABASE: 'supabase',
      FILES: 'r2',
      SIGN_IN: 'supabase',
      ...SUPABASE_SETTINGS,
      ...R2_SETTINGS,
      R2_BUCKET: bucket,
      DATABASE_URL: pooler.url(),
      DATABASE_CA: pooler.certificate,
    }
    return {
      db,
      pooler,
      r2,
      supabase,
      settings,
      async run(words, more = {}) {
        const strays: string[] = []
        const outside = { r2, supabase, sarvam: createStandInSarvam(), resend: createStandInResend() }
        vi.stubGlobal('fetch', outsideWith(outside, strays))
        const place = (await built('place.ts', 'place')) as Place
        const lines: string[] = []
        const code = await place({ ...settings, ...more }, words, (text) => lines.push(text))
        const said = lines.join('\n')
        expect(strays).toEqual([])
        expectFitForAll(said)
        return { code, said }
      },
      left: async () => ({
        rows: await rowsIn(db),
        logins: supabase.logins.length,
        files: r2.kept.size,
      }),
    }
  }
}

/** Kinds, counts, sizes and times, and nothing else. */
export function expectFitForAll(said: string): void {
  for (const pattern of AN_ID_OR_ADDRESS) expect(said).not.toMatch(pattern)
  const never = [DATABASE_PASSWORD, 'madeupproject', 'made-up', SUPABASE.secretKey, 'localhost:', 'Raman', 'raman']
  for (const word of never) expect(said).not.toContain(word)
}

export async function rowsIn(db: PGlite): Promise<number> {
  const { rows } = await db.query<{ name: string }>(
    `select tablename as name from pg_tables where schemaname = 'public'`,
  )
  if (rows.length === 0) return 0
  const all = rows.map(({ name }) => `(select count(*)::int from "${name.replaceAll('"', '""')}")`).join(' + ')
  return (await db.query<{ count: number }>(`select ${all} as count`)).rows[0]?.count ?? 0
}

/** What somebody may have left there while trying things out. */
export async function leavesThings({ db, r2, supabase }: APlace): Promise<void> {
  await db.exec(`
    with made as (insert into person (name, language) values ('Raman', 'ta-IN'), ('Meera', 'en-IN') returning id)
      insert into child_case (kind, thing_id, author_id, author_name, words, paths)
      select 'post', gen_random_uuid(), min(id::text)::uuid, 'Raman', 'words', '{police/file}' from made;
    insert into circle (name) values ('Raman family');
    insert into guess (key, tries, ends_at) values ('a', 1, now() + interval '1 day')`)
  for (const name of ['raman/tooth', 'police/file', 'about/pair']) {
    r2.kept.set(name, { bytes: new Uint8Array(2048), contentType: 'audio/webm', at: Date.now() })
  }
  for (const name of ['raman', 'meera']) {
    supabase.logins.push({ id: crypto.randomUUID(), email: `${name}@example.com`, password: 'mangoes' })
  }
}

/** As if nobody had ever said what this database is for. */
export const forgetMark = (db: PGlite) =>
  db.exec('drop table if exists building.purpose cascade; drop table if exists building.live_test')
