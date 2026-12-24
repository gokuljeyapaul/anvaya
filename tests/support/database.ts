import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))

/** Looks the tables up, so a new one can never leak from one test into the next. */
const EMPTY_EVERY_TABLE = `do $$ begin
  execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ') || ' cascade'
             from pg_tables where schemaname = 'public');
end $$`

let shared: Promise<PGlite> | undefined

/** An empty Postgres with every migration applied. Shared within a test file, because starting one is slow. */
export async function createTestDatabase(): Promise<PGlite> {
  shared ??= migrate()
  const db = await shared
  await db.exec(EMPTY_EVERY_TABLE)
  return db
}

/** A new database with every migration in a folder applied in order. */
export async function migrate(migrationsDir = MIGRATIONS): Promise<PGlite> {
  const files = await migrationFiles(migrationsDir)
  const db = new PGlite()
  for (const file of files) {
    try {
      await db.exec(await readFile(join(migrationsDir, file), 'utf8'))
    } catch (cause) {
      await db.close()
      throw new Error(`Migration ${file} failed`, { cause })
    }
  }
  return db
}

async function migrationFiles(dir: string): Promise<string[]> {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.sql')).toSorted()
  const seen = new Set<string>()
  for (const file of files) {
    const number = /^(\d{4})_[a-z0-9_]+\.sql$/.exec(file)?.[1]
    if (number === undefined) throw new Error(`Migration ${file} must be named like 0001_people.sql`)
    if (seen.has(number)) throw new Error(`Two migrations share the number ${number}`)
    seen.add(number)
  }
  return files
}
