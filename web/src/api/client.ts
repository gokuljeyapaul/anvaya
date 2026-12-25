import { API_VERSION, contract, ErrorBody } from '@anvaya/shared'
import type { Endpoint, EndpointName, ErrorCode, Output, PersonId, RequestInput } from '@anvaya/shared'

/** `people` are those whose city is needed. */
export type Result<T> =
  { ok: true; data: T } | { ok: false; error: ErrorCode | 'offline'; people?: PersonId[] | undefined }

export interface ClientOptions {
  baseUrl: string
  /** From the private question link. Sent as a header so it stays out of server logs. */
  linkToken?: string
  fetch?: typeof fetch
}

export type Call = <K extends EndpointName>(name: K, input: RequestInput<K>) => Promise<Result<Output<K>>>

/** The only way screens reach the backend. It never throws: every outcome is a Result. */
export function createClient({ baseUrl, linkToken, fetch: send = globalThis.fetch }: ClientOptions): Call {
  return async (name, input) => {
    const endpoint: Endpoint = contract[name]
    const { path, body } = splitInput(endpoint, input)
    const headers = new Headers()
    if (body !== null) headers.set('content-type', 'application/json')
    if (endpoint.access.who === 'link_holder' && linkToken) headers.set('x-anvaya-link', linkToken)

    let response: Response
    try {
      response = await send(baseUrl + API_VERSION + path, {
        method: endpoint.method,
        headers,
        body,
        credentials: 'include',
      })
    } catch {
      return { ok: false, error: 'offline' }
    }
    return readResult(endpoint, response) as Promise<Result<Output<typeof name>>>
  }
}

function splitInput(endpoint: Endpoint, input: object): { path: string; body: string | null } {
  const rest = new Map(Object.entries(input))
  const path = endpoint.path.replaceAll(/:(\w+)/g, (_match, param: string) => {
    const value = String(rest.get(param))
    rest.delete(param)
    return encodeURIComponent(value)
  })
  if (endpoint.method === 'GET') return { path: path + queryOf(rest), body: null }
  return { path, body: endpoint.method === 'DELETE' ? null : JSON.stringify(Object.fromEntries(rest)) }
}

/** Whatever wasn't asked for is left out. */
function queryOf(rest: Map<string, unknown>): string {
  const given = [...rest].filter(([, value]) => value !== undefined).map(([name, value]) => [name, String(value)])
  return given.length === 0 ? '' : `?${new URLSearchParams(given).toString()}`
}

async function readResult(endpoint: Endpoint, response: Response): Promise<Result<unknown>> {
  // Nothing to say, which screens know as `done`.
  const body: unknown = response.status === 204 ? { done: true } : await response.json().catch(() => null)
  if (response.ok) {
    const data = endpoint.output.safeParse(body)
    return data.success ? { ok: true, data: data.data } : { ok: false, error: 'internal' }
  }
  const refusal = ErrorBody.safeParse(body)
  if (!refusal.success) return { ok: false, error: 'internal' }
  const { code: error, people } = refusal.data
  return { ok: false, error, ...(people && { people }) }
}
