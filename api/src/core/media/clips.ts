import type { AudioId, Media, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { clean, Unclean } from './cleaning'
import { dropMedia } from './clearing'
import { openUpload } from './look'
import type { MediaNeeds } from './needs'
import type { createRecordings } from './recordings'
import type { Refusal } from './rules'
import { hold, isUnused, UNUSED } from './uses'

/** Half a minute, as big as any phone makes it. */
const CLIP_MAX_BYTES = 6 * 1024 * 1024

type ClipNeeds = Pick<MediaNeeds, 'db' | 'files' | 'trash' | 'background'> & {
  recordings: Pick<ReturnType<typeof createRecordings>, 'check'>
}

/** Short sounds that are only ever listened to once, and recordings that wait to be sent. */
export function createClips({ db, files, trash, background, recordings }: ClipNeeds) {
  async function read(owner: PersonId, audioId: AudioId): Promise<Blob | Refusal | null> {
    const [media] = await db.query<{ contentType: string; path: string; isReady: boolean }>(
      `select content_type as "contentType", status = 'ready' as "isReady",
              case when status = 'ready' then path else upload_path end as path
         from media where id = $1 and owner_id = $2 and kind = 'voice' and deleted_at is null and ${UNUSED}`,
      [audioId, owner],
    )
    const file = media && (await openUpload(files, media.path))
    if (!file) return null
    if (file.size > CLIP_MAX_BYTES) return 'file_too_big'
    const { contentType: type, isReady } = media
    try {
      // A phone writes the place into an MP4, and nobody else may know that.
      const isRaw = type === 'audio/mp4' && !isReady
      const sound = isRaw ? (await clean(type, file)).content : await file.read(0, file.size)
      return new Blob([await new Response(sound).arrayBuffer()], { type })
    } catch (error) {
      if (error instanceof Unclean) return 'file_type_refused'
      throw error
    }
  }

  return {
    /**
     * Gives the sound once, and deletes it before anybody has listened. So it stays nowhere, whatever happens next.
     * Null when it isn't theirs, never arrived, or is in use.
     */
    async takeClip(owner: PersonId, audioId: AudioId): Promise<Blob | Refusal | null> {
      const checked = await recordings.check(owner, audioId)
      if (checked === null || typeof checked === 'string') return checked
      const clip = await read(owner, audioId)
      if (clip === null) return null
      const isTaken = await db.transaction(async (tx) => {
        await hold(tx, [audioId])
        return (await isUnused(tx, audioId)) && (await dropMedia(tx, trash, audioId))
      })
      background(trash.empty())
      return isTaken ? clip : null
    },

    /** Of a recording they could send now. Null when it isn't theirs, isn't a voice, or is in use. */
    async statusToSend(owner: PersonId, audioId: AudioId, on: DatabasePort = db): Promise<Media['status'] | null> {
      const [media] = await on.query<{ status: Media['status'] }>(
        `select status from media where id = $1 and owner_id = $2 and kind = 'voice' and deleted_at is null and ${UNUSED}`,
        [audioId, owner],
      )
      return media?.status ?? null
    },
  }
}
