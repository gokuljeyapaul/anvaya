import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Runs SQL: several statements at once, or one with its own values. */
type Run = <Row>(sql: string, params?: unknown[]) => Promise<Row[]>
/** Everything inside happens, or none of it does. */
export type InTransaction = <T>(work: (run: Run) => Promise<T>) => Promise<T>

interface Migration {
  name: string
  sql: string
  fingerprint: string
}

/** Its message names a file of ours, and says nothing about anybody. */
export class MigrationStopped extends Error {}

/** Held until its transaction ends. A lock for longer would get lost where connections are shared. */
const ONE_AT_A_TIME = 'select pg_advisory_xact_lock(6283185307)'

/** Runs what is new, in order, and tells about each. Each runs completely or not at all, and never twice. */
export async function migrate(
  inTransaction: InTransaction,
  folder: string,
  tell: (name: string) => void = () => undefined,
): Promise<void> {
  const migrations = await readMigrations(folder)
  const ran = await inTransaction(async (run) => {
    await run(ONE_AT_A_TIME)
    // Apart from our own tables, which are all in SPEC.md.
    await run(`create schema if not exists building;
      create table if not exists building.migration (name text primary key, fingerprint text not null)`)
    return run<Omit<Migration, 'sql'>>('select name, fingerprint from building.migration')
  })
  const before = new Map(ran.map(({ name, fingerprint }) => [name, fingerprint]))
  refuseRewrittenHistory(migrations, before)

  for (const migration of migrations) {
    if (!before.has(migration.name) && (await runOnce(inTransaction, migration))) tell(migration.name)
  }
}

/** False when somebody else ran it in the meantime. */
async function runOnce(inTransaction: InTransaction, { name, sql, fingerprint }: Migration): Promise<boolean> {
  try {
    return await inTransaction(async (run) => {
      await run(ONE_AT_A_TIME)
      const already = await run('select 1 from building.migration where name = $1', [name])
      if (already.length > 0) return false
      await run(sql)
      await run('insert into building.migration (name, fingerprint) values ($1, $2)', [name, fingerprint])
      return true
    })
  } catch (cause) {
    const why = cause instanceof Error ? cause.message : 'unknown'
    throw new MigrationStopped(`Migration ${name} failed: ${why}`, { cause })
  }
}

function refuseRewrittenHistory(migrations: Migration[], before: ReadonlyMap<string, string>): void {
  const now = new Map(migrations.map(({ name, fingerprint }) => [name, fingerprint]))
  for (const [name, fingerprint] of before) {
    if (!now.has(name)) throw new MigrationStopped(`Migration ${name} ran on this database, but the file is gone`)
    if (now.get(name) !== fingerprint) {
      throw new MigrationStopped(`Migration ${name} was edited after it ran. Put it back, and add a new one instead`)
    }
  }
}

async function readMigrations(folder: string): Promise<Migration[]> {
  const names = (await readdir(folder)).filter((name) => name.endsWith('.sql')).toSorted()
  const wrong = names.find((name) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(name))
  if (wrong !== undefined) throw new MigrationStopped(`Migration ${wrong} must be named like 0001_people.sql`)
  const twice = names.find((name, i) => name.slice(0, 4) === names[i - 1]?.slice(0, 4))
  if (twice !== undefined) throw new MigrationStopped(`Migration ${twice} has the same number as another`)
  return Promise.all(
    names.map(async (name) => {
      const sql = await readFile(join(folder, name), 'utf8')
      return { name, sql, fingerprint: createHash('sha256').update(sql).digest('hex') }
    }),
  )
}
