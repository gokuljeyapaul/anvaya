const LONGEST_WAIT_MS = 120_000

export class NotReached extends Error {
  override readonly name = 'NotReached'

  constructor(service: string, error: unknown) {
    super(`${service} could not be reached (${kindOf(error)})`)
  }
}

interface Asked extends RequestInit {
  waitMs?: number
}

/** Sends one request. What goes wrong on the way can repeat the address, which says whose file it was. */
export async function reach(service: string, send: typeof fetch, url: string, asked: Asked): Promise<Response> {
  const { waitMs = LONGEST_WAIT_MS, ...request } = asked
  try {
    return await send(url, { ...request, signal: AbortSignal.timeout(waitMs) })
  } catch (error) {
    throw new NotReached(service, error)
  }
}

/** Like ECONNREFUSED or TimeoutError. */
function kindOf(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown'
  const { cause } = error
  const code = cause instanceof Error && 'code' in cause ? String(cause.code) : error.name
  return /^\w{1,60}$/.test(code) ? code : 'unknown'
}
