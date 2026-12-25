import type { AudioContentType, Input, Media, MediaId, Output, PersonId } from '@anvaya/shared'
import { AudioId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { createClearing, dropMedia, removeMedia } from './clearing'
import type { Removed } from './clearing'
import { createClips } from './clips'
import { createLook } from './look'
import type { MediaNeeds } from './needs'
import { createRecordings } from './recordings'
import { whyNot } from './rules'
import type { Refusal } from './rules'
import { makeRoom } from './start'
import { areFree, hold, letterSourceOf } from './uses'

export { dropMedia, dropRecording, forgetFiles, forgetMediaOf, forgetRecordings, handOverMedia } from './clearing'
export { UNUSED, UNUSED_BUT_FOR_DRAFTS } from './uses'
export type { Recording } from './recordings'
export type { MediaLimits, Refusal } from './rules'

/** SQL over `media`, for the contract's Media. */
export const MEDIA = `id, kind, content_type as "contentType", coalesce(bytes, 0)::float8 as bytes, status`

/** Every file a family sends. Owns: media. */
export function createMedia(needs: MediaNeeds) {
  const { db, files, trash, limits, background, noteArrival, wake } = needs

  async function read(tx: DatabasePort, mediaId: MediaId): Promise<Media & { path: string }> {
    const [media] = await tx.query<Media & { path: string }>(`select ${MEDIA}, path from media where id = $1`, [
      mediaId,
    ])
    if (!media) throw new Error('A file disappeared while being read')
    return media
  }

  const recordings = createRecordings(needs)
  return {
    async start(owner: PersonId, promised: Input<'startMedia'>): Promise<Output<'startMedia'> | Refusal> {
      const refusal = whyNot(limits, promised)
      if (refusal) return refusal
      const { url, ...rest } = await makeRoom(needs, { ownerId: owner, ...promised })
      return { uploadUrl: url, ...rest }
    },

    /** The phone says it has arrived. Null when nothing has. Saying it again changes nothing. */
    async finish(mediaId: MediaId): Promise<Media | null> {
      const [row] = await db.query<{ path: string; hasArrived: boolean }>(
        'select upload_path as path, arrived_at is not null as "hasArrived" from media where id = $1',
        [mediaId],
      )
      if (!row || (!row.hasArrived && !(await files.exists(row.path)))) return null
      const media = await db.transaction(async (tx) => {
        const isNew = await tx.query(
          'update media set arrived_at = now() where id = $1 and arrived_at is null and deleted_at is null returning 1',
          [mediaId],
        )
        if (isNew.length > 0) await noteArrival(tx, mediaId)
        return read(tx, mediaId)
      })
      wake()
      return media
    },

    async see(mediaId: MediaId): Promise<Output<'seeMedia'>> {
      const media = await read(db, mediaId)
      const link = media.status === 'ready' ? await files.playLink(media.path) : null
      return { ...media, url: link?.url ?? null, expiresAt: link?.expiresAt ?? null }
    },

    /** Not found when somebody else deleted it a moment ago. */
    async remove(mediaId: MediaId): Promise<Removed> {
      const removed = await db.transaction((tx) => removeMedia(tx, trash, mediaId))
      background(trash.empty())
      return removed
    },

    /** `tx` when somebody has to make sure first that the owner is still there. */
    async startRecording(
      owner: PersonId,
      contentType: AudioContentType,
      tx: DatabasePort = db,
    ): Promise<Output<'startUpload'>> {
      const room = await makeRoom({ db: tx, files }, { ownerId: owner, kind: 'voice', contentType, bytes: null })
      return { audioId: AudioId.parse(room.mediaId), uploadUrl: room.url, expiresAt: room.expiresAt }
    },
    recordings,
    ...createClips({ ...needs, recordings }),

    areFree,
    isFreeSample: (tx: DatabasePort, owner: PersonId, mediaId: MediaId) => areFree(tx, owner, [mediaId], true),
    /** Until the transaction ends, nobody else can use or delete these. */
    hold,
    letterSourceOf,
    async mayBePicture(tx: DatabasePort, owner: PersonId, mediaId: MediaId): Promise<boolean> {
      if (!(await areFree(tx, owner, [mediaId]))) return false
      return (await tx.query(`select 1 from media where id = $1 and kind = 'picture'`, [mediaId])).length > 0
    },
    drop: (tx: DatabasePort, mediaId: MediaId) => dropMedia(tx, trash, mediaId),
    emptyTrash: () => {
      background(trash.empty())
    },

    look: createLook(needs),
    clearLateUploads: createClearing(needs),
  }
}

export type MediaDoor = ReturnType<typeof createMedia>
