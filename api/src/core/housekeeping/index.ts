import { kindOf, PlainError } from '../plain-error'
import type { Trash } from '../trash'
import { WAYS } from './clearing'
import type { ClearingNeeds } from './clearing'
import { countMissing, listFiles } from './files'
import type { Listing } from './files'
import { KEEP, KINDS } from './kinds'
import type { Keep, Kind, Line } from './kinds'

export type { Keep, Kind, Line } from './kinds'
export { createWipe } from './wipe'

export interface HousekeepingNeeds extends ClearingNeeds {
  trash: Pick<Trash, 'empty'>
  /** How long each kind of thing is kept. What is left out is kept as long as KEEP says. */
  keep?: Partial<Keep>
  report: (error: unknown) => void
}

export interface CleanUp {
  /** Every kind, in the same order, also when there was none. */
  lines: Line[]
  /** Records whose file is gone. Only counted, never touched. */
  missingFiles: number
}

const BATCH = 100
/** Files before rows: what is lost or missing is told by comparing the two as they were found. */
const ORDER: Kind[] = ['lostFiles', ...KINDS.filter((kind) => kind !== 'lostFiles')]

/** Clears what is no longer needed. Two at once are fine, and one that is stopped is finished by the next. Owns: clean_up. */
export function createHousekeeping(needs: HousekeepingNeeds) {
  const { db, files, trash, report } = needs
  const keep: Keep = { ...KEEP, ...needs.keep }

  /** Whatever fails, the rest still happens. The original error may name anything, so only its kind is told. */
  async function attempt<T>(what: Kind | 'missingFiles', work: () => Promise<T>): Promise<T | null> {
    try {
      return await work()
    } catch (error) {
      report(new PlainError(`A clean-up could not finish with ${what}: ${kindOf(error)}`))
      return null
    }
  }

  async function writeDown(lines: Line[]): Promise<void> {
    await db.query(
      'insert into clean_up (kind, count, bytes) select * from unnest($1::text[], $2::int[], $3::bigint[])',
      [lines.map(({ kind }) => kind), lines.map(({ count }) => count), lines.map(({ bytes }) => bytes)],
    )
  }

  return {
    /** Without `confirm` it only says what would go, and changes nothing at all. */
    async cleanUp({ confirm, batch = BATCH }: { confirm: boolean; batch?: number }): Promise<CleanUp> {
      const lines: Line[] = KINDS.map((kind) => ({ kind, count: 0, bytes: 0 }))
      const listing: Listing | null = await attempt('lostFiles', () => listFiles(files))
      const missing = listing && (await attempt('missingFiles', () => countMissing(db, files, listing)))

      for (const kind of ORDER) {
        const days = keep[kind]
        const line = lines.find((one) => one.kind === kind)
        if (days === 'never' || !line) continue
        const note = (count: number, bytes = 0) => {
          line.count += count
          line.bytes += bytes
        }
        const work = WAYS[kind][confirm ? 'clear' : 'show']
        await attempt(kind, () => work({ ...needs, days, batch, listing, note }))
      }

      if (confirm) {
        await trash.empty()
        await attempt('records', () => writeDown(lines))
      }
      return { lines, missingFiles: missing ?? 0 }
    },
  }
}
