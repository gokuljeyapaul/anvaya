import type { AudioId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import type { Recording } from '../recording/microphone'
import type { PutFile } from '../recording/outbox'

export interface Uploads {
  /** Sends a recording once, however often it is asked. */
  send: (recording: Recording) => Promise<Result<AudioId>>
  /** It never arrived after all, or was cleared, so next time it goes again. */
  forget: () => void
}

/** For somebody who is signed in. Whoever answers from a private link has `recording/outbox.ts`. */
export function createUploads(call: Call, put: PutFile): Uploads {
  let arrived: { recording: Recording; audioId: AudioId } | null = null
  return {
    async send(recording) {
      if (arrived?.recording === recording) return { ok: true, data: arrived.audioId }
      const { audio, contentType } = recording
      const address = await call('startUpload', { contentType, bytes: audio.size })
      if (!address.ok) return address
      if (!(await put(address.data.uploadUrl, audio, contentType))) return { ok: false, error: 'offline' }
      arrived = { recording, audioId: address.data.audioId }
      return { ok: true, data: arrived.audioId }
    },
    forget() {
      arrived = null
    },
  }
}
