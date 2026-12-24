import type { EndpointName, ErrorCode, Output, RequestInput } from '@anvaya/shared'

export type Result<T> = { ok: true; data: T } | { ok: false; error: ErrorCode | 'offline' }

export interface ClientOptions {
  baseUrl: string
  /** From the private question link. Sent as a header so it stays out of server logs. */
  linkToken?: string
  fetch?: typeof fetch
}

export type Call = <K extends EndpointName>(name: K, input: RequestInput<K>) => Promise<Result<Output<K>>>

export function createClient(_options: ClientOptions): Call {
  return () => Promise.resolve({ ok: false, error: 'offline' })
}
