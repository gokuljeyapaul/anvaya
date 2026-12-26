import { HttpFailed } from '../http-failed'
import type { TemporaryLink } from '../ports'
import { reach } from '../reach'
import { sign, signLink } from './signature'
import type { Keys } from './signature'

export interface R2Needs extends Keys {
  /** Of the whole account, like https://<account>.r2.cloudflarestorage.com. */
  endpoint: string
  bucket: string
  send: typeof fetch
}

interface Request {
  /** Nothing means the bucket itself. */
  path?: string
  query?: Record<string, string>
  headers?: Record<string, string>
  body?: BodyInit
}

/** Signed requests to one bucket. */
export function createBucket({ endpoint, bucket, send, ...keys }: R2Needs) {
  const addressOf = (path?: string) => `${new URL(endpoint).origin}/${bucket}${path === undefined ? '' : `/${path}`}`

  return {
    /** Fails for every answer but a good one, and says only its number: the answer repeats the path. */
    async ask(method: string, { path, query = {}, headers = {}, body }: Request): Promise<Response> {
      const signed = sign(keys, { method, address: addressOf(path), query, headers })
      const response = await reach('R2', send, signed.url, { method, headers: signed.headers, body: body ?? null })
      if (response.ok) return response
      await response.body?.cancel()
      throw new HttpFailed('R2', response.status)
    },

    /** For one file, for so many seconds. Whoever uses it must send exactly these headers. */
    link(
      method: string,
      path: string,
      lastsS: number,
      { query = {}, headers = {} }: Pick<Request, 'query' | 'headers'> = {},
    ): TemporaryLink {
      // R2 counts in whole seconds.
      const now = new Date(Math.floor(Date.now() / 1000) * 1000)
      return {
        url: signLink(keys, { method, address: addressOf(path), query, headers }, lastsS, now),
        expiresAt: new Date(now.getTime() + lastsS * 1000).toISOString(),
      }
    },
  }
}

export type Bucket = ReturnType<typeof createBucket>
