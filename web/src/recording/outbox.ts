import type { AudioContentType } from '@anvaya/shared'
import type { Call } from '../api/client'

export interface Draft {
  recording: Blob
  contentType: AudioContentType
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
  keep: (recording: Blob, contentType: AudioContentType) => Promise<void>
  /** Safe to call as often as you like. */
  deliver: () => Promise<Delivery>
}

export function createOutbox(_key: string, _store: DraftStore, _call: Call, _put: PutFile): Outbox {
  return { keep: () => Promise.resolve(), deliver: () => Promise.resolve('nothing_to_send') }
}
