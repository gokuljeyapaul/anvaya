import { HttpFailed } from '../http-failed'
import { jsonFrom } from '../json-from'

const API = 'https://api.sarvam.ai'
/** For every request, so nothing waits forever. */
export const LONGEST_WAIT_MS = 120_000

export interface SarvamNeeds {
  apiKey: string
  send: typeof fetch
}

/** Sends JSON, or a form as it is, and gives back JSON. Without a body, it asks with GET. Never sends anything twice. */
export type CallSarvam = (
  path: string,
  body?: object,
  options?: { method?: string; headers?: Record<string, string> },
) => Promise<unknown>

export function createClient({ apiKey, send }: SarvamNeeds): CallSarvam {
  return async (path, body, { method = body ? 'POST' : 'GET', headers = {} } = {}) => {
    const isForm = body instanceof FormData || body instanceof ReadableStream
    const response = await send(API + path, {
      method,
      // A form comes with its own type, with the mark that keeps its parts apart.
      headers: {
        ...headers,
        'api-subscription-key': apiKey,
        ...(isForm ? {} : { 'content-type': 'application/json' }),
      },
      ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
      body: isForm ? body : body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(LONGEST_WAIT_MS),
    })
    if (!response.ok) throw new HttpFailed('Sarvam', response.status)
    return response.status === 204 ? null : jsonFrom(response)
  }
}
