import type { PutFile } from './outbox'

const ALREADY_THERE = 412

/** Sends a file straight to storage. Its link was signed for exactly these headers. */
export function createPutFile(send: typeof fetch = globalThis.fetch): PutFile {
  return async (url, file, contentType) => {
    const headers = { 'content-type': contentType, 'if-none-match': '*' }
    try {
      const answer = await send(url, { method: 'PUT', headers, body: file })
      // Only the answer to an earlier try can have been lost: nobody else has this link.
      return answer.ok || answer.status === ALREADY_THERE
    } catch {
      return false
    }
  }
}
