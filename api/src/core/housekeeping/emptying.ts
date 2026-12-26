import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { kindOf, PlainError } from '../plain-error'
import { everyFile, listFiles } from './files'
import { FAMILIES, notFor, purposeOf } from './purpose'
import { refuseWhileBusy } from './turns'

export interface EmptyingNeeds {
  db: DatabasePort
  files: Pick<FilesPort, 'list' | 'remove'>
  logins: { count: () => Promise<number>; removeAll: () => Promise<void> }
}

export interface Left {
  /** Only the tables that have something in them. */
  rows: { table: string; count: number }[]
  logins: number
  files: number
  bytes: number
}

export const isNothing = ({ rows, logins, files }: Left) => rows.length === 0 && logins === 0 && files === 0

/** All there is, also what no version of Anvaya knows of. */
export async function countAll({ db, files, logins }: EmptyingNeeds): Promise<Left> {
  const rows = await countRows(db)
  const all = [...(await everyFile(files)).values()]
  return {
    rows,
    files: all.length,
    bytes: all.reduce((sum, { bytes }) => sum + bytes, 0),
    logins: await logins.count(),
  }
}

async function countRows(db: DatabasePort): Promise<Left['rows']> {
  const tables = await tablesIn(db)
  if (tables.length === 0) return []
  // These names come from the database, which also wrote the quotes around them.
  const each = tables.map(({ name, place }) => `select ${place} as table, count(*)::int as count from ${name}`)
  return (await db.query<Left['rows'][number]>(each.join(' union all '))).filter(({ count }) => count > 0)
}

const tablesIn = (db: DatabasePort) =>
  db.query<{ name: string; place: string }>(
    `select format('public.%I', tablename) as name, quote_literal(tablename) as place
       from pg_tables where schemaname = 'public' order by tablename`,
  )

/** Removes everything from the place for testing. Another place, or one that somebody uses, is never touched. */
export async function emptyTestingPlace({ db, files, logins }: EmptyingNeeds, run: string): Promise<void> {
  const all = await everyFile(files)
  if (all.has(FAMILIES)) throw notFor('families')
  // First, and by itself: when the mark isn't there, nothing after this happens.
  await db.transaction(async (tx) => {
    await refuseUnlessTesting(tx, run)
    const tables = await tablesIn(tx)
    if (tables.length > 0) await tx.query(`truncate ${tables.map(({ name }) => name).join(', ')}`)
  })
  const failed: string[] = []
  const attempt = (what: string, work: Promise<unknown>) =>
    work.catch((error: unknown) => failed.push(`${what} (${kindOf(error)})`))
  await attempt('logins', logins.removeAll())
  // One by one, so that one that can't go keeps no other. Removing costs nothing at R2.
  for (const path of all.keys()) await attempt('files', files.remove([path]))
  if (failed.length > 0) {
    throw new PlainError(`Not everything could be emptied: ${[...new Set(failed)].join(', ')}. Run it again.`)
  }
}

export async function refuseUnlessTesting(db: DatabasePort, run: string): Promise<void> {
  const purpose = await purposeOf(db)
  if (purpose !== 'testing') throw notFor(purpose)
  await refuseWhileBusy(db, run)
}

/** What even starting afresh leaves, and how many of the files that are there belong to it. */
export async function keptForThePolice({ db, files }: Pick<EmptyingNeeds, 'db' | 'files'>) {
  const [cases = { count: 0 }] = await db.query<{ count: number }>('select count(*)::int as count from child_case')
  if (cases.count === 0) return { cases: 0, files: 0 }
  // One that has moved is still called by its first path.
  const [lying, called] = [await everyFile(files), await listFiles(db, files)]
  const kept = await db.query<{ path: string }>('select distinct unnest(paths) as path from child_case')
  return { cases: cases.count, files: kept.filter(({ path }) => lying.has(path) || called.has(path)).length }
}
