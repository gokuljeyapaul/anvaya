import { API_VERSION, contract } from '@anvaya/shared'
import type { Endpoint, EndpointName } from '@anvaya/shared'
import { Hono } from 'hono'
import type { Context as HonoContext } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, setCookie } from 'hono/cookie'
import type { Caller } from '../access/can'
import { addressOf } from '../access/network'
import { NotReady } from '../integrations/ports'
import { refuse, succeed } from './answer'
import { AppError } from './app-error'
import { SESSION_COOKIE, sessionTokenFrom } from './session'
import type { Context, Handlers, Services } from './types'

const SESSION_SECONDS = 90 * 24 * 60 * 60
const MAX_BODY_BYTES = 64 * 1024

/** A handler with its exact types set aside. The contract's schemas check the values instead. */
type AnyHandler = (
  input: unknown,
  context: Omit<Context<EndpointName>, 'caller'> & { caller: Caller },
) => Promise<unknown>

/** Builds every route from the contract, so no route can skip the origin, privacy or shape checks. */
export function createApp(handlers: Handlers, services: Services): Hono {
  const app = new Hono()

  app.onError((error, c) => {
    if (error instanceof AppError) return refuse(c, error.code, error.people)
    if (error instanceof NotReady) return refuse(c, 'not_ready')
    services.report(error)
    return refuse(c, 'internal')
  })
  app.notFound((c) => refuse(c, 'not_found'))
  app.use(bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => refuse(c, 'body_too_big') }))
  app.get('/health', async (c) => {
    await services.checkDatabase?.()
    return c.json({ ok: true })
  })

  for (const name of Object.keys(contract) as EndpointName[]) {
    const endpoint: Endpoint = contract[name]
    const handler = handlers[name] as AnyHandler | undefined
    app.on(endpoint.method, API_VERSION + endpoint.path, async (c) => {
      // HEAD gets what GET would, without the body.
      if (endpoint.method !== 'GET') await checkRequest(c, services.webOrigin)
      const caller = await services.identify(c.req.raw)
      await checkAccess(c, endpoint, caller, services)
      const input = await readInput(c, endpoint)
      if (!handler) throw new AppError('not_ready')

      const sessionToken = sessionTokenFrom(c.req.raw)
      let session: string | null | undefined
      let isThere = false
      const output = await handler(input, {
        caller,
        sessionToken,
        address: addressOf(c.req.raw),
        setSession: (token) => {
          session = token
        },
        wasThere: () => {
          isThere = true
        },
      })
      if (session) await services.takeOver?.(caller, sessionToken, session)
      if (session !== undefined) writeSession(c, session)

      // Parsing drops any field the contract does not declare.
      return succeed(c, endpoint, endpoint.output.parse(output) as object, isThere)
    })
  }
  refuseOtherMethods(app)
  return app
}

/** Said about the address alone, before anybody looks at who is asking or whether the thing exists. */
function refuseOtherMethods(app: Hono): void {
  const allowed = new Map<string, string[]>()
  for (const { method, path } of Object.values<Endpoint>(contract)) {
    const others = allowed.get(path) ?? []
    allowed.set(path, [...others, method, ...(method === 'GET' ? ['HEAD'] : [])])
  }
  for (const [path, methods] of allowed) {
    app.all(API_VERSION + path, (c) => {
      c.header('Allow', methods.join(', '))
      return refuse(c, 'method_not_allowed')
    })
  }
}

/** Stops another website from making changes with a visitor's session. */
async function checkRequest(c: HonoContext, webOrigin: string): Promise<void> {
  if (c.req.header('origin') !== webOrigin) throw new AppError('wrong_origin')
  const [type = ''] = (c.req.header('content-type') ?? '').split(';')
  if (type.trim().toLowerCase() !== 'application/json' && hasBody(c.req.method) && (await c.req.text()) !== '') {
    throw new AppError('json_needed')
  }
}

const hasBody = (method: string) => method === 'POST' || method === 'PUT'

async function checkAccess(c: HonoContext, { access }: Endpoint, caller: Caller, services: Services): Promise<void> {
  // Comes first, so a phone in a child's hand is refused whatever isn't made for it, also what is added later.
  if (caller.kind === 'child' && access.who !== 'child_view') throw new AppError('child_view_open')
  if (access.who === 'anyone') return
  if (access.who === 'link_holder') {
    checkLink(caller, access.evenIfUsed ?? false)
    return
  }
  if (caller.kind !== (access.who === 'child_view' ? 'child' : 'member')) throw new AppError('sign_in_required')
  if (access.who === 'member') await checkRule(c, access, caller, services)
}

async function checkRule(
  c: HonoContext,
  { action, thing, param }: Extract<Endpoint['access'], { who: 'member' }>,
  caller: Caller,
  { can }: Services,
): Promise<void> {
  if (!(await can(caller, action, { kind: thing, id: c.req.param(param) ?? '' }))) throw new AppError('not_found')
}

function checkLink(caller: Caller, evenIfUsed: boolean): void {
  if (caller.kind !== 'link') throw new AppError('sign_in_required')
  if (caller.used && !evenIfUsed) throw new AppError('link_unusable')
}

async function readInput(c: HonoContext, endpoint: Endpoint): Promise<unknown> {
  const given = endpoint.method === 'GET' ? c.req.query() : hasBody(endpoint.method) ? await readJsonObject(c) : {}
  // Path parameters come last: they are what checkAccess approved.
  const result = endpoint.input.safeParse({ ...given, ...c.req.param() })
  if (!result.success) throw new AppError('invalid_request')
  return result.data
}

async function readJsonObject(c: HonoContext): Promise<object> {
  const text = await c.req.text()
  if (text === '') return {}
  try {
    const body: unknown = JSON.parse(text)
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) return body
  } catch {
    // Not JSON: refused below, like any other wrong shape.
  }
  throw new AppError('invalid_request')
}

function writeSession(c: HonoContext, token: string | null): void {
  const options = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const
  if (token === null) deleteCookie(c, SESSION_COOKIE, options)
  else setCookie(c, SESSION_COOKIE, token, { ...options, maxAge: SESSION_SECONDS })
}
