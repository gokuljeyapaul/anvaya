import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { Trash } from '../trash'
import { findDue, isStillDue } from './due'
import type { MediaNeeds } from './needs'
import { mustStay } from './uses'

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
  await putInTrash(tx, trash, mediaId)
  return true
}

/** For whoever sent it. Not while a story or a post still needs it: those are deleted whole. */
export async function removeMedia(tx: DatabasePort, trash: Bin, mediaId: string): Promise<Removed> {
  await holdProfile(tx, mediaId)
  if (await mustStay(tx, mediaId)) return 'media_in_use'
  return (await dropMedia(tx, trash, mediaId)) ? 'removed' : 'not_found'
}
export type Removed = 'removed' | 'media_in_use' | 'not_found'

/** Comes before the file itself, as it does when choosing a picture, so the two can't wait for each other. */
async function holdProfile(tx: DatabasePort, mediaId: string): Promise<void> {
  await tx.query('select 1 from person where picture_id = $1 for no key update', [mediaId])
}

/** Both the shown copy and the upload, when the media has been deleted. */
export async function putInTrash(tx: DatabasePort, trash: Bin, mediaId: string): Promise<void> {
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

/** Someone who was here without a login turned out to have an account. */
export async function handOverMedia(tx: DatabasePort, from: PersonId, to: PersonId): Promise<void> {
  await tx.query('update media set owner_id = $2 where owner_id = $1', [from, to])
}

/** The regular tidying up. */
export function createClearing({ db, trash }: Pick<MediaNeeds, 'db' | 'trash'>) {
  async function clearUnused(): Promise<void> {
    for (const id of await findDue(db, 'unused')) {
      await db.transaction(async (tx) => {
        if (await isStillDue(tx, 'unused', id)) await dropMedia(tx, trash, id)
      })
    }
  }

  /** A phone can send a file again while its link lasts, even after the first was cleaned or deleted. */
  async function clearLateUploads(): Promise<void> {
    for (const id of await findDue(db, 'uploadOver')) {
      await db.transaction(async (tx) => {
        if (await isStillDue(tx, 'uploadOver', id)) await clearLateUpload(tx, id)
      })
    }
  }

  async function clearLateUpload(tx: DatabasePort, mediaId: string): Promise<void> {
    await putInTrash(tx, trash, mediaId)
    const deleted = await tx.query('delete from media where id = $1 and deleted_at is not null returning 1', [mediaId])
    if (deleted.length > 0) return
    const [media] = await tx.query<{ uploadPath: string; isShown: boolean }>(
      `update media set upload_ended = true where id = $1
       returning upload_path as "uploadPath", status = 'ready' and path = upload_path as "isShown"`,
      [mediaId],
    )
    if (media && !media.isShown) await trash.add(tx, [media.uploadPath])
  }

  return async (): Promise<void> => {
    await clearUnused()
    await clearLateUploads()
  }
}
