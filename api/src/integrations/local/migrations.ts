import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PGlite } from '@electric-sql/pglite'

/** Runs what is new, in order. Each file runs completely or not at all, and never twice. */
export async function migrate(db: PGlite, folder: string): Promise<void> {
  // Apart from our own tables, because only the build machine keeps track this way.
  await db.exec(`create schema if not exists building;
    create table if not exists building.migration (name text primary key, fingerprint text not null)`)
  const { rows } = await db.query<{ name: string; fingerprint: string }>(
    'select name, fingerprint from building.migration',
  )
  const ran = new Map(rows.map(({ name, fingerprint }) => [name, fingerprint]))
  const files = await migrationFiles(folder)
  const gone = [...ran.keys()].find((name) => !files.includes(name))
  if (gone !== undefined) throw new Error(`Migration ${gone} ran on this database, but the file is gone`)

  for (const file of files) {
    const sql = await readFile(join(folder, file), 'utf8')
    const fingerprint = createHash('sha256').update(sql).digest('hex')
    if (!ran.has(file)) await run(db, file, sql, fingerprint)
    else if (ran.get(file) !== fingerprint) {
      throw new Error(`Migration ${file} was edited after it ran. Put it back, and add a new one instead`)
    }
  }
}

async function run(db: PGlite, file: string, sql: string, fingerprint: string): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx.exec(sql)
      await tx.query('insert into building.migration (name, fingerprint) values ($1, $2)', [file, fingerprint])
    })
  } catch (cause) {
    throw new Error(`Migration ${file} failed: ${cause instanceof Error ? cause.message : 'unknown'}`, { cause })
  }
}

async function migrationFiles(folder: string): Promise<string[]> {
  const files = (await readdir(folder)).filter((name) => name.endsWith('.sql')).toSorted()
  const wrong = files.find((name) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(name))
  if (wrong !== undefined) throw new Error(`Migration ${wrong} must be named like 0001_people.sql`)
  const twice = files.find((name, i) => name.slice(0, 4) === files[i - 1]?.slice(0, 4))
  if (twice !== undefined) throw new Error(`Migration ${twice} has the same number as another`)
  return files
}
