import type { PersonId } from '@anvaya/shared'
import { peopleAround, peopleWhoSee, startAnew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import type { Trash } from '../trash'
import type { MediaNeeds } from './needs'
import { forgetShareOf } from './share'
import { mustStay, UNUSED } from './uses'

type Bin = Pick<Trash, 'add'>

/** False when it was already deleted. Its row stays a while, to clear whatever its upload link still brings. */
export async function dropMedia(tx: DatabasePort, trash: Bin, mediaId: string): Promise<boolean> {
  await holdProfile(tx, mediaId)
  const dropped = await tx.query(
    'update media set deleted_at = now() where id = $1 and deleted_at is null returning 1',
    [mediaId],
  )
  if (dropped.length === 0) return false
  await tx.query('update person set picture_id = null where picture_id = $1', [mediaId])
  await tx.query('update person set wanted_picture_id = null where wanted_picture_id = $1', [mediaId])
  await tx.query('delete from memory_thing where media_id = $1', [mediaId])
  await putInTrash(tx, trash, mediaId)
  return true
}

/** For whoever sent it. Not while a story, a post or a letter still needs it: those are deleted whole. */
export async function removeMedia(tx: DatabasePort, trash: Bin, mediaId: string): Promise<Removed> {
  await holdProfile(tx, mediaId)
  if (await mustStay(tx, mediaId)) return 'media_in_use'
  await startAnew(tx, await whoHas(tx, mediaId))
  return (await dropMedia(tx, trash, mediaId)) ? 'removed' : 'not_found'
}

/** Whoever sees it as somebody's picture, or in a memory that stays when it goes. */
async function whoHas(tx: DatabasePort, mediaId: string): Promise<PersonId[]> {
  const owners = await tx.query<{ id: string }>('select id from person where picture_id = $1', [mediaId])
  const memories = await tx.query<{ id: string }>('select memory_id as id from memory_thing where media_id = $1', [
    mediaId,
  ])
  const around = await Promise.all(owners.map(({ id }) => peopleAround(tx, id)))
  const see = await peopleWhoSee(
    tx,
    memories.map(({ id }) => ({ kind: 'memory', id })),
  )
  return [...around.flat(), ...see]
}
export type Removed = 'removed' | 'media_in_use' | 'not_found'

/** Comes before the file itself, as it does when choosing a picture, so the two can't wait for each other. */
async function holdProfile(tx: DatabasePort, mediaId: string): Promise<void> {
  await tx.query('select 1 from person where $1 in (picture_id, wanted_picture_id) order by id for no key update', [
    mediaId,
  ])
}

/** Its copy was made while somebody deleted it, or closed the circle or account it was in. Then the copy goes too. */
export async function dropLateCopy(tx: DatabasePort, trash: Bin, media: { id: string } & Paths): Promise<void> {
  const kept = await tx.query('select 1 from media where id = $1 and deleted_at is null', [media.id])
  if (kept.length === 0) await trash.add(tx, [media.uploadPath, media.path])
}
interface Paths {
  uploadPath: string
  path: string
}

/** Both the shown copy and the upload, when the media has been deleted. */
async function putInTrash(tx: DatabasePort, trash: Bin, mediaId: string): Promise<void> {
  const [media] = await tx.query<{ uploadPath: string; path: string }>(
    'select upload_path as "uploadPath", path from media where id = $1 and deleted_at is not null',
    [mediaId],
  )
  if (media) await trash.add(tx, [media.uploadPath, media.path])
}

/** What somebody recorded and then deleted, unless another turn has the same recording. */
export async function dropRecording(tx: DatabasePort, trash: Bin, path: string): Promise<void> {
  const used = await tx.query('select 1 from turn where audio_path = $1', [path])
  if (used.length > 0) return
  const [media] = await tx.query<{ id: string }>('select id from media where path = $1', [path])
  if (media) await dropMedia(tx, trash, media.id)
  // A recording from before there was a list of files.
  else await trash.add(tx, [path])
}

/**
 * For a circle or an account that closes: the rows go at once, not only the files. A file that still lands afterwards
 * belongs to nothing, and housekeeping clears it a day later. One that something still uses stays.
 */
export async function forgetRecordings(tx: DatabasePort, trash: Bin, paths: string[]): Promise<void> {
  await tx.query('select 1 from media where path = any($1) order by id for update', [paths])
  await forget(tx, trash, 'path = any($1)', paths)
  // Some are from before there was a list of files, so they never had a row.
  const without = await tx.query<{ path: string }>(
    `select said.path from unnest($1::text[]) as said (path)
      where not exists (select 1 from media where media.path = said.path)
        and not exists (select 1 from turn where turn.audio_path = said.path)`,
    [paths],
  )
  await trash.add(
    tx,
    without.map(({ path }) => path),
  )
}

/** The same, for files that were in something else that goes. */
export async function forgetFiles(tx: DatabasePort, trash: Bin, mediaIds: string[]): Promise<void> {
  await tx.query('select 1 from media where id = any($1::uuid[]) order by id for update', [mediaIds])
  await forget(tx, trash, 'id = any($1::uuid[])', mediaIds)
}

/** Everything someone sent that nothing uses any more. */
export async function forgetMediaOf(tx: DatabasePort, trash: Bin, owner: PersonId): Promise<void> {
  await forgetShareOf(tx, owner)
  await tx.query('select 1 from media where owner_id = $1 order by id for update', [owner])
  await forget(tx, trash, 'owner_id = $1', owner)
}

async function forget(tx: DatabasePort, trash: Bin, which: string, param: unknown): Promise<void> {
  const gone = await tx.query<{ uploadPath: string; path: string }>(
    `delete from media where ${which} and ${UNUSED} returning upload_path as "uploadPath", path`,
    [param],
  )
  await trash.add(
    tx,
    gone.flatMap(({ uploadPath, path }) => [uploadPath, path]),
  )
}

/** Someone who was here without a login turned out to have an account. */
export async function handOverMedia(tx: DatabasePort, from: PersonId, to: PersonId): Promise<void> {
  await tx.query('update media set owner_id = $2 where owner_id = $1', [from, to])
}

/** An upload link lasts an hour, and what was started then may still take a while to land. */
const UPLOAD_IS_OPEN = `interval '2 hours'`
/** Nothing can arrive through its link any more, so whatever came late can go. */
const UPLOAD_IS_OVER = `not upload_ended and (deleted_at is not null or status <> 'waiting')
  and greatest(created_at, coalesce(deleted_at, created_at)) < now() - ${UPLOAD_IS_OPEN}`
const MOST_AT_ONCE = 100

/**
 * Part of the regular catch-up. A phone can send a file again while its link lasts, even after the first was cleaned or
 * deleted. What is kept for some days is cleared by housekeeping instead.
 */
export function createClearing({ db, trash }: Pick<MediaNeeds, 'db' | 'trash'>) {
  return async (): Promise<void> => {
    const over = await db.query<{ id: string }>(
      `select id from media where ${UPLOAD_IS_OVER} order by created_at limit ${String(MOST_AT_ONCE)}`,
    )
    for (const { id } of over) await db.transaction((tx) => clearLateUpload(tx, id))
  }

  async function clearLateUpload(tx: DatabasePort, mediaId: string): Promise<void> {
    await tx.query('select 1 from media where id = $1 for update', [mediaId])
    // Asked again while holding on to it, because somebody may just have deleted it.
    const over = await tx.query(`select 1 from media where id = $1 and ${UPLOAD_IS_OVER}`, [mediaId])
    if (over.length === 0) return
    await putInTrash(tx, trash, mediaId)
    const deleted = await tx.query('delete from media where id = $1 and deleted_at is not null returning 1', [mediaId])
    if (deleted.length > 0) return
    const [media] = await tx.query<{ uploadPath: string; isShown: boolean }>(
      // Older recordings are still played from where the phone put them.
      `update media set upload_ended = true where id = $1
       returning upload_path as "uploadPath", status = 'ready' and path = upload_path as "isShown"`,
      [mediaId],
    )
    if (media && !media.isShown) await trash.add(tx, [media.uploadPath])
  }
}
