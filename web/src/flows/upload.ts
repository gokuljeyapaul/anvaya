import type { AudioId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import type { Recording } from '../recording/microphone'
import type { PutFile } from '../recording/outbox'

export interface Uploads {
  /**
   * Sends a recording and then does something with it. If it was cleared meanwhile, or went out with something whose
   * answer never reached us, it goes up once more.
   */
  use: <T>(recording: Recording, ask: (audioId: AudioId) => Promise<Result<T>>) => Promise<Used<T>>
  /** Next time it goes again. */
  forget: () => void
}

/** `uploading` when the recording itself was refused, and not what it was for. */
export type Used<T> = Result<T> & { uploading?: true }

/** For somebody who is signed in. Whoever answers from a private link has `recording/outbox.ts`. */
export function createUploads(call: Call, put: PutFile): Uploads {
  let arrived: { recording: Recording; audioId: AudioId } | null = null

  async function send(recording: Recording): Promise<Result<AudioId>> {
    if (arrived?.recording === recording) return { ok: true, data: arrived.audioId }
    const { audio, contentType } = recording
    const address = await call('startUpload', { contentType, bytes: audio.size })
    if (!address.ok) return address
    if (!(await put(address.data.uploadUrl, audio, contentType))) return { ok: false, error: 'offline' }
    arrived = { recording, audioId: address.data.audioId }
    return { ok: true, data: arrived.audioId }
  }

  const uploads: Uploads = {
    async use(recording, ask) {
      const once = async () => {
        const sent = await send(recording)
        return sent.ok ? ask(sent.data) : { ...sent, uploading: true as const }
      }
      const isGone = (used: Used<unknown>) => !used.ok && used.error === 'invalid_request' && !used.uploading
      const first = await once()
      if (!isGone(first)) return first
      uploads.forget()
      const second = await once()
      if (isGone(second)) uploads.forget()
      return second
    },
    forget() {
      arrived = null
    },
  }
  return uploads
}
