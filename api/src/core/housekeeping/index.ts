import type { FilesPort } from '../../integrations/ports'
import { kindOf, PlainError } from '../plain-error'
import type { Trash } from '../trash'
import { ifTheyMayGo, lostFiles, WAYS } from './clearing'
import type { ClearingNeeds } from './clearing'
import { countMissing, listFiles } from './files'
import type { Listing } from './files'
import { KEEP, KINDS } from './kinds'
import type { Keep, Kind, Line } from './kinds'
import { checkTheyBelongTogether, countCleanUp } from './pair'

export type { Keep, Kind, Line } from './kinds'
export { createWipe } from './wipe'
export { countAll, emptyTestingPlace, isNothing, keptForThePolice, refuseUnlessTesting } from './emptying'
export type { EmptyingNeeds, Left } from './emptying'
export { FAMILIES, markAs, notFor, purposeOf } from './purpose'
export { beginTurn, endTurn, leftBefore, noteLeft } from './turns'

export interface HousekeepingNeeds extends ClearingNeeds {
  files: ClearingNeeds['files'] & Pick<FilesPort, 'size' | 'read' | 'write'>
  trash: Pick<Trash, 'empty'>
  /** How long each kind of thing is kept. What is left out is kept as long as KEEP says. */
  keep?: Partial<Keep>
  report: (error: unknown) => void
}

export interface CleanUpInput {
  confirm: boolean
  batch?: number
  lost?: number | undefined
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
  async function attempt<T>(what: Kind | 'storage' | 'missingFiles', work: () => Promise<T>): Promise<T | null> {
    try {
      return await work()
    } catch (error) {
      report(
        error instanceof PlainError
          ? error
          : new PlainError(`A clean-up could not finish with ${what}: ${kindOf(error)}`),
      )
      return null
    }
  }

  async function finish(lines: Line[]): Promise<void> {
    if (keep.records !== 'never') await needs.media.forgetPastDays()
    await db.query(
      'insert into clean_up (kind, count, bytes) select * from unnest($1::text[], $2::int[], $3::bigint[])',
      [lines.map(({ kind }) => kind), lines.map(({ count }) => count), lines.map(({ bytes }) => bytes)],
    )
  }

  /**
   * A database from a backup knows nothing of the newest recordings, and has forgotten what was deleted. So nothing at
   * all goes until somebody has looked, and says exactly how many files are lost.
   */
  async function begin(given: Omit<CleanUpInput, 'batch'> & { batch: number; listing: Listing | null }): Promise<true> {
    const pair = await checkTheyBelongTogether(needs, given.confirm)
    if (!given.confirm || !pair) return true
    const days = keep.lostFiles
    if (pair.isBehind) {
      const { length } = days === 'never' ? [] : await lostFiles({ ...given, db, days })
      if (given.lost !== length) {
        throw new PlainError(
          `This database is older than its storage, as after a backup was put back. So nothing was removed. ${ifTheyMayGo(length)}`,
        )
      }
    }
    await countCleanUp(needs, pair)
    return true
  }

  return {
    /**
     * Without `confirm` it only says what would go, and changes nothing at all. When more files than usual look lost,
     * they stay until somebody says in `lost` exactly how many may go.
     */
    async cleanUp({ confirm, batch = BATCH, lost }: CleanUpInput): Promise<CleanUp> {
      const lines: Line[] = KINDS.map((kind) => ({ kind, count: 0, bytes: 0 }))
      const listing: Listing | null = await attempt('lostFiles', () => listFiles(db, files))
      if (!(await attempt('storage', () => begin({ confirm, batch, listing, lost })))) return { lines, missingFiles: 0 }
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
        await attempt(kind, () => work({ ...needs, days, batch, listing, lost, note }))
      }

      if (confirm) {
        await trash.empty()
        await attempt('records', () => finish(lines))
      }
      return { lines, missingFiles: missing ?? 0 }
    },
  }
}
