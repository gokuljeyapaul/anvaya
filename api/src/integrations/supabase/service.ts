import { HttpFailed } from '../http-failed'
import { jsonFrom } from '../json-from'
import { TooManyTries } from '../ports'
import { reach } from '../reach'

const LONGEST_WAIT_MS = 15_000

export interface SupabaseNeeds {
  url: string
  secretKey: string
  send: typeof fetch
}

/** Null when Supabase refused for one of the reasons we expect. */
export type AskSupabase = (
  method: string,
  path: string,
  body?: object,
  expected?: string[],
  address?: string,
) => Promise<unknown>

export function createService({ url, secretKey, send }: SupabaseNeeds): AskSupabase {
  return async (method, path, body, expected = [], address = '') => {
    const response = await reach('Supabase', send, `${new URL(url).origin}/auth/v1${path}`, {
      method,
      // The new kind of key is not a token, so it is refused as a Bearer.
      headers: {
        apikey: secretKey,
        ...(body ? { 'content-type': 'application/json' } : {}),
        // Without it every visitor counts as our server, and one who keeps guessing stops everybody.
        ...(address === '' ? {} : { 'sb-forwarded-for': address }),
      },
      body: body ? JSON.stringify(body) : null,
      waitMs: LONGEST_WAIT_MS,
    })
    return response.ok ? jsonFrom(response) : refusalIn(response, expected)
  }
}

async function refusalIn(response: Response, expected: string[]): Promise<null> {
  if (response.status === 429) throw new TooManyTries('Supabase')
  // Its message can repeat the email, so only the code is ever looked at.
  const { error_code: code } = ((await jsonFrom(response).catch(() => null)) ?? {}) as { error_code?: unknown }
  if (typeof code === 'string' && expected.includes(code)) return null
  throw new HttpFailed('Supabase', response.status)
}
