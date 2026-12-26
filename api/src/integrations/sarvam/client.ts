import { HttpFailed } from '../http-failed'
import { jsonFrom } from '../json-from'

const API = 'https://api.sarvam.ai'
/** For every request, so nothing waits forever. */
export const LONGEST_WAIT_MS = 120_000

export interface SarvamNeeds {
  apiKey: string
  send: typeof fetch
  /** How long to wait for an answer, when it isn't the usual. */
  longestWaitMs?: number
}

/** Sends JSON, or a form as it is, and gives back JSON. Without a body, it asks with GET. Never sends anything twice. */
export type CallSarvam = (
  path: string,
  body?: object,
  options?: { method?: string; headers?: Record<string, string> },
) => Promise<unknown>

export function createClient({ apiKey, send, longestWaitMs = LONGEST_WAIT_MS }: SarvamNeeds): CallSarvam {
  return async (path, body, { method = body ? 'POST' : 'GET', headers = {} } = {}) => {
    const { headers: ofBody, ...content } = contentOf(body)
    const response = await send(API + path, {
      method,
      headers: { ...headers, 'api-subscription-key': apiKey, ...ofBody },
      ...content,
      signal: AbortSignal.timeout(longestWaitMs),
    })
    if (!response.ok) throw new HttpFailed('Sarvam', response.status)
    return response.status === 204 ? null : jsonFrom(response)
  }
}

/** A form comes with its own type, with the mark that keeps its parts apart. */
function contentOf(body?: object) {
  if (body instanceof FormData) return { body }
  if (body instanceof ReadableStream) return { body: body as BodyInit, duplex: 'half' }
  return { body: body ? JSON.stringify(body) : null, headers: { 'content-type': 'application/json' } }
}
