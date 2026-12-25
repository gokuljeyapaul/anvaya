import { API_VERSION, contract, ErrorBody, INVITATION_HEADER, LINK_HEADER } from '@anvaya/shared'
import type { Endpoint, EndpointName, ErrorCode, Output, PersonId, RequestInput } from '@anvaya/shared'
import { codeFor, withoutUnknownKinds } from './newer-answers'

/** `people` are those whose city is needed. */
export type Result<T> =
  { ok: true; data: T } | { ok: false; error: ErrorCode | 'offline'; people?: PersonId[] | undefined }

export interface ClientOptions {
  baseUrl: string
  /** From the private question link. Sent as a header so it stays out of server logs. */
  linkToken?: string
  /** From the link of an invitation, and sent the same way. */
  invitationToken?: string
  fetch?: typeof fetch
}

export type Call = <K extends EndpointName>(name: K, input: RequestInput<K>) => Promise<Result<Output<K>>>

/** The only way screens reach the backend. It never throws: every outcome is a Result. */
export function createClient({
  baseUrl,
  linkToken,
  invitationToken,
  fetch: send = globalThis.fetch,
}: ClientOptions): Call {
  return async (name, input) => {
    const endpoint: Endpoint = contract[name]
    const { path, body } = splitInput(endpoint, input)
    const { who } = endpoint.access
    const headers = new Headers()
    if (body !== null) headers.set('content-type', 'application/json')
    if (who === 'link_holder' && linkToken) headers.set(LINK_HEADER, linkToken)
    if ((who === 'invitation_holder' || who === 'invited_member') && invitationToken) {
      headers.set(INVITATION_HEADER, invitationToken)
    }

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

/** A refusal as we write them, with a code that came after this app. */
const NewerRefusal = ErrorBody.extend({ code: ErrorBody.shape.title })

async function readResult(endpoint: Endpoint, response: Response): Promise<Result<unknown>> {
  // Nothing to say, which screens know as `done`.
  const body: unknown = response.status === 204 ? { done: true } : await response.json().catch(() => null)
  if (response.ok) {
    const seen = endpoint.output.safeParse(body)
    const data = seen.success ? seen : endpoint.output.safeParse(withoutUnknownKinds(body, seen.error.issues))
    return data.success ? { ok: true, data: data.data } : { ok: false, error: 'internal' }
  }
  const refusal = ErrorBody.safeParse(body)
  if (!refusal.success) {
    const isOurs = NewerRefusal.safeParse(body).success
    return { ok: false, error: isOurs ? codeFor(response.status) : 'internal' }
  }
  const { code: error, people } = refusal.data
  return { ok: false, error, ...(people && { people }) }
}
