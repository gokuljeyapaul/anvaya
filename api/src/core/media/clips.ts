import type { AudioId, Media, PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { clean, Unclean } from './cleaning'
import type { Upload } from './cleaning'
import { dropMedia } from './clearing'
import { openUpload, unlessGone } from './look'
import type { MediaNeeds } from './needs'
import type { createRecordings } from './recordings'
import type { Refusal } from './rules'
import { countAsClip } from './share'
import { hold, isUnused, UNUSED } from './uses'

/** Half a minute, and as big as any phone makes it. */
const CLIP_MAX = { seconds: 30, bytes: 6 * 1024 * 1024 }

type ClipNeeds = Pick<MediaNeeds, 'db' | 'files' | 'trash' | 'background' | 'limits' | 'now'> & {
  recordings: Pick<ReturnType<typeof createRecordings>, 'check'>
}

/** Short sounds that are only ever listened to once, and recordings that wait to be sent. */
export function createClips({ db, files, trash, background, limits, now, recordings }: ClipNeeds) {
  async function listenTo(type: string, file: Upload): Promise<Blob | Refusal> {
    try {
      // A phone writes the place into a recording, and nobody else may know that. Cleaning it twice changes nothing.
      const { content, heard } = await clean('voice', type, file)
      const sound = await new Response(content).arrayBuffer()
      // Anything longer would cost more than what is set aside for it, and so might one that nobody can count.
      if (heard.ms === null) return 'file_type_refused'
      if (heard.ms > CLIP_MAX.seconds * 1000) return 'file_too_big'
      return new Blob([sound], { type })
    } catch (error) {
      if (error instanceof Unclean) return 'file_type_refused'
      throw error
    }
  }

  async function read(owner: PersonId, audioId: AudioId): Promise<Blob | Refusal | null> {
    const [media] = await db.query<{ contentType: string; path: string }>(
      `select content_type as "contentType",
              case when status = 'ready' then path else upload_path end as path
         from media where id = $1 and owner_id = $2 and kind = 'voice' and deleted_at is null and ${UNUSED}`,
      [audioId, owner],
    )
    const file = media && (await openUpload(files, media.path))
    if (!file) return null
    if (file.size > CLIP_MAX.bytes) return 'file_too_big'
    return unlessGone(files, media.path, listenTo(media.contentType, file))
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
        if (!(await isUnused(tx, audioId)) || !(await dropMedia(tx, trash, audioId))) return false
        await countAsClip(tx, limits, { owner, now: now() })
        return true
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
