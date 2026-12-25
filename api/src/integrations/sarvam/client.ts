import { HttpFailed } from '../http-failed'
import { jsonFrom } from '../json-from'

const API = 'https://api.sarvam.ai'
/** For every request, so nothing waits forever. */
export const LONGEST_WAIT_MS = 120_000

export interface SarvamNeeds {
  apiKey: string
  send: typeof fetch
}

/** Sends JSON and gives back JSON. Without a body, it asks with GET. */
export type CallSarvam = (path: string, body?: object) => Promise<unknown>

export function createClient({ apiKey, send }: SarvamNeeds): CallSarvam {
  return async (path, body) => {
    const response = await send(API + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'api-subscription-key': apiKey, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(LONGEST_WAIT_MS),
    })
    if (!response.ok) throw new HttpFailed('Sarvam', response.status)
    return jsonFrom(response)
  }
}
