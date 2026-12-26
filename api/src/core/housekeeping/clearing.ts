import type { CircleId, MediaId } from '@anvaya/shared'
import type { DatabasePort, FilesPort, StoredFile } from '../../integrations/ports'
import { READING_PLACE } from '../../access/seeing-readings'
import { forgetOldDrafts } from '../letters'
import type { MediaDoor } from '../media'
import { PlainError } from '../plain-error'
import { asDays, countRows, deleteRows, QUIET, rowsOf, UNUSED_UPLOAD, UNUSED_UPLOAD_LATER } from './due'
import { isUsual, unknownOf } from './files'
import type { Listing } from './files'
import type { Kind } from './kinds'

export interface ClearingNeeds {
  db: DatabasePort
  files: Pick<FilesPort, 'list' | 'exists' | 'remove'>
  media: Pick<MediaDoor, 'drop' | 'forgetPastDays'>
  /** Everything in it, as part of the caller's transaction. The circle is locked already. */
  closeCircle: (tx: DatabasePort, circleId: CircleId) => Promise<void>
}

export interface Round extends ClearingNeeds {
  days: number
  batch: number
  /** Null when storage would not say. */
  listing: Listing | null
  /** How many lost files somebody has looked at, and is sure of. */
  lost: number | undefined
  /** Called as soon as something is gone, or would go, so a run that breaks off still counts right. */
  note: (count: number, bytes?: number) => void
}

interface Way {
  /** Only looks. */
  show: (round: Round) => Promise<void>
  clear: (round: Round) => Promise<void>
}

/** How each kind of thing is found and cleared, in small steps. No step asks storage for anything while it holds a row. */
export const WAYS: Record<Kind, Way> = {
  unusedUploads: { show: showUploads, clear: clearUploads },
  lostFiles: {
    async show(round) {
      for (const { bytes } of await lostFiles(round)) round.note(1, bytes)
    },
    clear: clearLost,
  },
  endedLinks: rows('endedLinks'),
  finishedWork: rows('finishedWork'),
  failedWork: rows('failedWork'),
  records: rows('records'),
  quietCircles: { show: showQuiet, clear: clearQuiet },
}

function rows(kind: Kind): Way {
  return {
    async show({ db, days, note }) {
      for (const one of rowsOf(kind)) note(await countRows(db, one, days))
    },
    async clear({ db, days, batch, note }) {
      for (const one of rowsOf(kind)) {
        await inBatches(async () => {
          const count = await deleteRows(db, one, days, batch)
          note(count)
          return count
        })
      }
    },
  }
}

interface Upload {
  id: MediaId
  paths: string[]
}
const UPLOAD = 'select id, array[upload_path, path] as paths from media'

/** As big as they really are, which is nothing for one that was never sent. */
function sizeOf(listing: Listing | null, paths: string[]): number {
  return [...new Set(paths)].reduce((sum, path) => sum + (listing?.get(path)?.bytes ?? 0), 0)
}

async function showUploads({ db, days, listing, note }: Round): Promise<void> {
  const due = await db.query<Upload>(`${UPLOAD} where ${UNUSED_UPLOAD_LATER}`, [asDays(days)])
  for (const { paths } of due) note(1, sizeOf(listing, paths))
}

async function clearUploads({ db, media, days, batch, listing, note }: Round): Promise<void> {
  const dropOne = (id: MediaId) =>
    db.transaction(async (tx) => {
      await tx.query('select 1 from media where id = $1 for update', [id])
      // Asked again while holding on to it, because somebody may just have put it to use.
      const [due] = await tx.query<Upload>(`${UPLOAD} where ${UNUSED_UPLOAD} and id = $2`, [asDays(days), id])
      return due && (await media.drop(tx, id)) ? due : null
    })

  // They hold on to their files, and nothing else does.
  await inBatches(() => db.transaction((tx) => forgetOldDrafts(tx, asDays(days), batch)))
  await inBatches(async () => {
    const due = await db.query<{ id: MediaId }>(
      `select id from media where ${UNUSED_UPLOAD} order by created_at, id limit $2`,
      [asDays(days), batch],
    )
    let cleared = 0
    for (const { id } of due) {
      const dropped = await dropOne(id)
      if (!dropped) continue
      cleared += 1
      note(1, sizeOf(listing, dropped.paths))
    }
    return cleared
  })
}

/** All of them, before the first is removed. */
export async function lostFiles({
  db,
  days,
  batch,
  listing,
}: Pick<Round, 'db' | 'days' | 'batch' | 'listing'>): Promise<StoredFile[]> {
  const before = Date.now() - asDays(days) * 24 * 60 * 60 * 1000
  const old = [...(listing?.values() ?? [])].filter(({ storedAt }) => Date.parse(storedAt) < before)
  const lost: StoredFile[] = []
  for (let i = 0; i < old.length; i += batch) {
    const some = old.slice(i, i + batch)
    const unknown = await unknownOf(
      db,
      some.map(({ path }) => path),
    )
    lost.push(...some.filter(({ path }) => unknown.has(path)))
  }
  return lost
}

export const ifTheyMayGo = (count: number) =>
  `There are ${String(count)}. If they may all go, add: --lost ${String(count)}`

/** A database that knows of no file at all is more likely the wrong one, or an empty one. */
async function isNothingNew({ db, listing }: Round, lost: number): Promise<boolean> {
  return isUsual(lost, listing?.size ?? 0) && (await db.query('select 1 from media limit 1')).length > 0
}

/** One that storage refuses doesn't stand in the way of the others. */
async function clearLost(round: Round): Promise<void> {
  const lost = await lostFiles(round)
  if (lost.length === 0) return
  const isSure = round.lost === undefined ? await isNothingNew(round, lost.length) : round.lost === lost.length
  if (!isSure) throw new PlainError(`Kept every lost file. ${ifTheyMayGo(lost.length)}`)
  const failed: unknown[] = []
  for (const { path, bytes } of lost) {
    try {
      await round.files.remove([path])
      round.note(1, bytes)
    } catch (error) {
      failed.push(error)
    }
  }
  if (failed.length > 0) throw failed[0]
}

async function showQuiet({ db, days, listing, note }: Round): Promise<void> {
  const quiet = await db.query<{ id: CircleId }>(`select id from circle where ${QUIET}`, [asDays(days)])
  for (const { id } of quiet) note(1, sizeOf(listing, await filesIn(db, id)))
}

async function clearQuiet({ db, closeCircle, days, batch, listing, note }: Round): Promise<void> {
  const closeOne = (id: CircleId) =>
    db.transaction(async (tx) => {
      await tx.query('select 1 from circle where id = $1 for update', [id])
      // Asked again while holding on to it, because somebody may just have opened it.
      const still = await tx.query(`select 1 from circle where ${QUIET} and id = $2`, [asDays(days), id])
      if (still.length === 0) return null
      const paths = await filesIn(tx, id)
      await closeCircle(tx, id)
      return paths
    })

  await inBatches(async () => {
    const quiet = await db.query<{ id: CircleId }>(
      `select id from circle where ${QUIET} order by opened_on, id limit $2`,
      [asDays(days), batch],
    )
    let closed = 0
    for (const { id } of quiet) {
      const paths = await closeOne(id)
      if (!paths) continue
      closed += 1
      note(1, sizeOf(listing, paths))
    }
    return closed
  })
}

/** What was said in a circle, read aloud, or sent to everyone. What is in a post stays with its author. */
async function filesIn(db: DatabasePort, circleId: CircleId): Promise<string[]> {
  const found = await db.query<{ path: string }>(
    `with said as (select turn.id, audio_path from turn join thread on thread.id = thread_id where circle_id = $1)
     select audio_path as path from said where audio_path is not null
     union
     select content->>'path' from derived join said on said.id = turn_id where kind = 'read_aloud'
     union
     select ${READING_PLACE} from reading where circle_id = $1 and made_at is not null
     union
     select path from media join letter_media on media_id = media.id join letter on letter.id = letter_id
      where circle_id = $1 and to_everyone`,
    [circleId],
  )
  return found.map(({ path }) => path)
}

/** Until there is nothing left, or another clean-up is doing the rest. */
async function inBatches(clearSome: () => Promise<number>): Promise<void> {
  for (let cleared = await clearSome(); cleared > 0;) cleared = await clearSome()
}
