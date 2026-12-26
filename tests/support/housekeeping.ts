import { inspect } from 'node:util'
import type { PGlite } from '@electric-sql/pglite'
import { expect } from 'vitest'
import type { createAnvaya } from '../../api/src/anvaya'
import type { World } from './world'

/** Everything that is kept for a while, in the order SPEC.md lists it, with its setting and how long at first. */
export const KEPT = {
  unusedUploads: ['KEEP_UNUSED_UPLOADS', 1],
  lostFiles: ['KEEP_LOST_FILES', 1],
  endedLinks: ['KEEP_ENDED_LINKS', 30],
  finishedWork: ['KEEP_FINISHED_WORK', 7],
  failedWork: ['KEEP_FAILED_WORK', 30],
  records: ['KEEP_RECORDS', 90],
  quietCircles: ['KEEP_QUIET_CIRCLES', 'never'],
} as const
export type Kind = keyof typeof KEPT
export const KINDS = Object.keys(KEPT) as Kind[]
export type Keep = Record<Kind, number | 'never'>

export interface Line {
  kind: Kind
  count: number
  bytes: number
}
export interface CleanUpReport {
  lines: Line[]
  /** Records whose file is gone. Only counted, never touched. */
  missingFiles: number
}
export interface CleanUp {
  confirm: boolean
  batch?: number
  /** How many lost files somebody has looked at and said may go. Needed only when they are more than usual. */
  lost?: number
}
/** What createAnvaya gives back, with its housekeeping. */
export type Housekeeper = ReturnType<typeof createAnvaya> & {
  cleanUp: (input: CleanUp) => Promise<CleanUpReport>
  wipe: (input: { appName: string }) => Promise<void>
}

export const SHOW = { confirm: false }
export const lineOf = ({ lines }: CleanUpReport, kind: Kind) => lines.find((line) => line.kind === kind)
export const countOf = (report: CleanUpReport, kind: Kind) => lineOf(report, kind)?.count
/** Somebody looked first, and says that this many lost files may go. */
export async function clearsAll(world: Pick<World, 'cleanUp'>, more: Partial<CleanUp> = {}): Promise<CleanUpReport> {
  const lost = countOf(await world.cleanUp(SHOW), 'lostFiles') ?? 0
  return world.cleanUp({ confirm: true, lost, ...more })
}
/** Which kinds had something to clear. */
export const clearedIn = ({ lines }: CleanUpReport) => lines.filter(({ count }) => count > 0).map(({ kind }) => kind)

const DAY_MS = 24 * 60 * 60 * 1000
/** Further than any date in a test, so moving a day never lands on one that is already taken. */
const FAR = 40_000

/** Moves every time in the database, and every file, this many days back. */
export async function daysPass(world: Pick<World, 'db' | 'files'>, days: number): Promise<void> {
  world.files.age(days * DAY_MS)
  await daysPassIn(world.db, days)
}

export async function daysPassIn(db: Pick<PGlite, 'query' | 'exec'>, days: number): Promise<void> {
  const { rows } = await db.query<{ table: string; names: string[] }>(
    `select quote_ident(columns.table_name) as table, json_agg(quote_ident(column_name)) as names
       from information_schema.columns join pg_tables on tablename = columns.table_name and schemaname = 'public'
      where table_schema = 'public' and (data_type like 'timestamp%' or data_type = 'date') group by 1`,
  )
  const move = (by: number) =>
    rows.map(({ table, names }) => {
      const later = names.map((name) => `${name} = ${name} + interval '${String(by * 24)} hours'`).join(', ')
      return `update ${table} set ${later};`
    })
  await db.exec([...move(FAR), ...move(-FAR - days)].join('\n'))
}

/** Counts wrong tries, so it changes even when nothing else may. */
const TRIES = 'guess'

/** Every row of every table, and every file. */
export async function everything(world: Pick<World, 'db' | 'files'>): Promise<Record<string, string[]>> {
  const all = await everythingAndTries(world)
  return Object.fromEntries(Object.entries(all).filter(([name]) => name !== TRIES))
}

export async function everythingAndTries(world: Pick<World, 'db' | 'files'>): Promise<Record<string, string[]>> {
  const { rows } = await world.db.query<{ name: string }>(
    `select tablename as name from pg_tables where schemaname = 'public' order by 1`,
  )
  const all: Record<string, string[]> = { files: [...world.files.stored].toSorted() }
  for (const { name } of rows) {
    const { rows: found } = await world.db.query<{ row: string }>(
      `select to_jsonb(one)::text as row from "${name}" one order by 1`,
    )
    all[name] = found.map(({ row }) => row)
  }
  return all
}

/** Counts of tries and new accounts are cleared with ended links, so they'd be among what a test counts. */
export const forgetTries = (world: Pick<World, 'db'>) => world.db.exec(`delete from ${TRIES}`)

/** The tables that have something in them. */
export async function tablesInUse(world: World): Promise<string[]> {
  const all = Object.entries(await everythingAndTries(world))
  return all.filter(([name, rows]) => name !== 'files' && rows.length > 0).map(([name]) => name)
}

const AN_ID = /[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/i
const AN_ADDRESS = /\w@\w|:\/\//
const A_PATH = /[\w-]+\/[\w-]+/
export const AN_ID_OR_ADDRESS = [AN_ID, AN_ADDRESS]

/** The public may read this, so it names nobody and nothing. */
export function expectNothingPrivate(shown: string, privately: Iterable<string> = []): void {
  for (const pattern of [AN_ID, AN_ADDRESS, A_PATH]) expect(shown).not.toMatch(pattern)
  for (const word of privately) expect(shown).not.toContain(word)
}

/** All that printing something would show, but for the lines that say where in our own code it happened. */
export function asPrinted(value: unknown): string {
  return inspect(value, { depth: 10, showHidden: true })
    .split('\n')
    .filter((line) => !/^\s*at |\[stack\]/.test(line))
    .join('\n')
}

/** Everything a family wrote, said or is called. */
export async function wordsIn(world: Pick<World, 'db'>): Promise<string[]> {
  const { rows } = await world.db.query<{ word: string }>(
    `select name as word from person union select name from circle union select name from call_name
      union select text from turn where text is not null union select email from invitation`,
  )
  return rows.map(({ word }) => word)
}
