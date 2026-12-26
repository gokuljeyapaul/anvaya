import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { inject } from 'vitest'
import type {} from './prepare-database'

/** Looks the tables up, so a new one can never leak from one test into the next. */
const EMPTY_EVERY_TABLE = `do $$ begin
  execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ') || ' cascade'
             from pg_tables where schemaname = 'public');
end $$`

/**
 * Shared within a test file, because starting one is slow. Begun with the file, or its first test would pay for that out
 * of its own time.
 */
let shared = inject('preparedDatabase') ? loadPrepared() : undefined
await shared

/** An empty Postgres with every migration applied. */
export async function createTestDatabase(): Promise<PGlite> {
  shared ??= loadPrepared()
  const db = await shared
  await db.exec(EMPTY_EVERY_TABLE)
  return db
}

async function loadPrepared(): Promise<PGlite> {
  return PGlite.create({ loadDataDir: new Blob([await readFile(inject('preparedDatabase'))]) })
}
