import type { AudioContentType, ErrorCode } from '@anvaya/shared'
import type { Call } from '../api/client'

export interface Draft {
  recording: Blob
  contentType: AudioContentType
  /** His answer to "May Anvaya write this down and translate it?" */
  aiAllowed: boolean
  /** Set once the recording has fully arrived, so a retry never sends it twice. */
  uploadedAs: string | null
}

/** Somewhere on this phone that survives closing the page. */
export interface DraftStore {
  save: (key: string, draft: Draft) => Promise<void>
  load: (key: string) => Promise<Draft | null>
  remove: (key: string) => Promise<void>
}

/** Sends a file to an upload link. False if it did not fully arrive. */
export type PutFile = (url: string, file: Blob, contentType: string) => Promise<boolean>

/** `waiting` can be tried again. `refused` cannot, but the recording is still on this phone. */
export type Delivery = 'sent' | 'waiting' | 'refused' | 'nothing_to_send'

export interface Outbox {
  keep: (draft: Omit<Draft, 'uploadedAs'>) => Promise<void>
  /** Safe to call as often as you like. */
  deliver: () => Promise<Delivery>
}

/** Keeps a recording on this phone until Anvaya confirms it arrived. */
export function createOutbox(key: string, store: DraftStore, call: Call, put: PutFile): Outbox {
  async function upload({ recording, contentType }: Draft): Promise<{ audioId: string } | { failed: Failure }> {
    const link = await call('startAnswerUpload', { contentType, bytes: recording.size })
    if (!link.ok) return { failed: failureOf(link.error) }
    const { audioId, uploadUrl } = link.data
    return (await put(uploadUrl, recording, contentType)) ? { audioId } : { failed: 'waiting' }
  }

  return {
    keep: (draft) => store.save(key, { ...draft, uploadedAs: null }),

    async deliver() {
      const draft = await store.load(key)
      if (!draft) return 'nothing_to_send'

      const uploaded = draft.uploadedAs === null ? await upload(draft) : { audioId: draft.uploadedAs }
      if ('failed' in uploaded) return uploaded.failed
      const { audioId } = uploaded
      await store.save(key, { ...draft, uploadedAs: audioId })

      const answered = await call('answer', { audioId, aiAllowed: draft.aiAllowed })
      if (!answered.ok) return failureOf(answered.error)
      await store.remove(key)
      return 'sent'
    },
  }
}

type Failure = Extract<Delivery, 'waiting' | 'refused'>

const LATER: (ErrorCode | 'offline')[] = ['offline', 'internal', 'too_many_tries', 'too_many_files', 'still_working']

const failureOf = (error: ErrorCode | 'offline'): Failure => (LATER.includes(error) ? 'waiting' : 'refused')
