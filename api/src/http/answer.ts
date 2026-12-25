import { errorBody, ERROR_CONTENT_TYPE } from '@anvaya/shared'
import type { Endpoint, ErrorCode, PersonId } from '@anvaya/shared'
import type { Context } from 'hono'

/** For somebody who asks again later: it isn't there yet, but it will be. */
const BEING_MADE: unknown[] = ['waiting', 'working', 'daily_limit']

/** `output` is checked by now. `wasThere` is what the handler said about something it would otherwise have made. */
export function succeed(c: Context, endpoint: Endpoint, output: object, wasThere: boolean): Response {
  c.header('Cache-Control', 'no-store')
  const status = statusOf(endpoint, output, wasThere)
  if (status === 204) return c.body(null, 204)
  // `made` is about something new, so what was there already, or is ready, needs no address.
  if (status !== 200 && endpoint.made) c.header('Location', relativeTo(c.req.path, addressOf(endpoint.made, output)))
  return c.json(output, status)
}

function statusOf({ statuses }: Endpoint, output: object, wasThere: boolean) {
  const [usual, otherwise = usual] = statuses
  if (usual === 202) return BEING_MADE.includes(valueAt(output, 'status')) ? usual : otherwise
  return wasThere ? otherwise : usual
}

function addressOf({ at, from }: NonNullable<Endpoint['made']>, output: object): string {
  return from === undefined ? at : at.replace(/:\w+/, encodeURIComponent(String(valueAt(output, from))))
}

const valueAt = (output: object, field: string) =>
  field.split('.').reduce<unknown>((inside, name) => (inside as Record<string, unknown>)[name], output)

/**
 * The same address, as seen from the one that was asked for: `../../letters/<id>`. Live, everything is below `/api`,
 * which is taken off before it gets here, so an address from the top would lead nowhere.
 */
function relativeTo(asked: string, address: string): string {
  const here = asked.split('/').slice(1, -1)
  const there = address.split('/').slice(1)
  // Only the version is the same in both. Sharing more would save a few letters.
  const [, ...below] = here
  return [...below.map(() => '..'), ...there].join('/')
}

/** The same for every reason and every address, so that "not yours" can't be told from "not there". */
export function refuse(c: Context, code: ErrorCode, people?: PersonId[]): Response {
  const body = errorBody(code, people)
  c.header('Cache-Control', 'no-store')
  // Every 401 has to name a way in. Never "Basic": browsers would ask for a password of their own.
  if (body.status === 401) c.header('WWW-Authenticate', 'Session')
  return c.body(JSON.stringify(body), body.status, { 'Content-Type': ERROR_CONTENT_TYPE })
}
