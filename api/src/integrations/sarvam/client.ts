const API = 'https://api.sarvam.ai'
const MINUTES_2 = 120_000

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
      signal: AbortSignal.timeout(MINUTES_2),
    })
    if (!response.ok) throw new SarvamError(response.status)
    return (await response.json()) as unknown
  }
}

/** Says only the status: 402 is out of credits, 429 is too fast. The answer itself may quote the story. */
export class SarvamError extends Error {
  constructor(status: number) {
    super(`Sarvam answered ${String(status)}`)
    this.name = `Sarvam${String(status)}`
  }
}
