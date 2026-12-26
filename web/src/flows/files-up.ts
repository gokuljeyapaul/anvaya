import type { MediaId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import type { PutFile } from '../recording/outbox'

export interface FileToSend {
  kind: 'voice' | 'picture' | 'video' | 'page' | 'voice_sample'
  file: Blob
  contentType: string
}

/** What a phone can give us. A picture in another format is turned into one of these by most phones. */
export const FILE_TYPES = {
  picture: ['image/jpeg', 'image/png', 'image/webp'],
  page: ['image/jpeg', 'image/png', 'image/webp'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
} as const

const LOOK_AGAIN_MS = 1000
const MOST_LOOKS = 120

/**
 * Sends each file once for each thing it goes into, because a file belongs to one post or letter only. Nothing can be
 * made with a file before hidden details were taken out of it, so this waits until it is ready.
 */
export function createFilesUp(call: Call, put: PutFile) {
  const arrived = new Map<string, Map<Blob, MediaId>>()
  const ready = new Set<MediaId>()

  async function one({ kind, file, contentType }: FileToSend): Promise<Result<MediaId>> {
    const address = await call('startMedia', { kind, contentType, bytes: file.size })
    if (!address.ok) return address
    const { mediaId, uploadUrl } = address.data
    if (!(await put(uploadUrl, file, contentType))) return { ok: false, error: 'offline' }
    const finished = await call('finishMedia', { mediaId, status: 'sent' })
    if (!finished.ok) return finished
    if (finished.data.status === 'ready') ready.add(mediaId)
    return { ok: true, data: mediaId }
  }

  async function untilReady(mediaId: MediaId): Promise<Result<MediaId>> {
    for (let look = 0; look < MOST_LOOKS && !ready.has(mediaId); look += 1) {
      if (look > 0) await new Promise((resolve) => setTimeout(resolve, LOOK_AGAIN_MS))
      const seen = await call('seeMedia', { mediaId })
      if (!seen.ok) return seen
      if (seen.data.status === 'refused') return { ok: false, error: 'file_type_refused' }
      if (seen.data.status === 'ready') ready.add(mediaId)
    }
    return ready.has(mediaId) ? { ok: true, data: mediaId } : { ok: false, error: 'still_working' }
  }

  return {
    async send(files: FileToSend[], into: string): Promise<Result<MediaId[]>> {
      const here = arrived.get(into) ?? new Map<Blob, MediaId>()
      arrived.set(into, here)
      const ids: MediaId[] = []
      // One after the other, so a slow line finishes something.
      for (const file of files) {
        const known = here.get(file.file)
        const sent: Result<MediaId> = known ? { ok: true, data: known } : await one(file)
        if (!sent.ok) return sent
        here.set(file.file, sent.data)
        ids.push(sent.data)
      }
      for (const id of ids) {
        const cleaned = await untilReady(id)
        if (!cleaned.ok) return cleaned
      }
      return { ok: true, data: ids }
    },
    /** Next time they go again. */
    forget(): void {
      arrived.clear()
    },
  }
}
