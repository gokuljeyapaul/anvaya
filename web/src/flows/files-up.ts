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

/** Sends each file once for each thing it goes into, because a file belongs to one post or letter only. */
export function createFilesUp(call: Call, put: PutFile) {
  const arrived = new Map<string, Map<Blob, MediaId>>()

  async function one({ kind, file, contentType }: FileToSend): Promise<Result<MediaId>> {
    const address = await call('startMedia', { kind, contentType, bytes: file.size })
    if (!address.ok) return address
    const { mediaId, uploadUrl } = address.data
    if (!(await put(uploadUrl, file, contentType))) return { ok: false, error: 'offline' }
    const finished = await call('finishMedia', { mediaId, status: 'sent' })
    return finished.ok ? { ok: true, data: mediaId } : finished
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
      return { ok: true, data: ids }
    },
    /** Next time they go again. */
    forget(): void {
      arrived.clear()
    },
  }
}
