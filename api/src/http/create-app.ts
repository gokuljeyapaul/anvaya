import { API_VERSION, contract, refusalIn } from '@anvaya/shared'
import type { Access, Action, Endpoint, EndpointName } from '@anvaya/shared'
import { Hono } from 'hono'
import type { Context as HonoContext } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, setCookie } from 'hono/cookie'
import type { Caller } from '../access/can'
import { AccountClosed } from '../access/still-in'
import { CheckNeeded, TooLongToShare } from '../core/safety'
import { addressOf } from '../access/network'
import { TooManyTries } from '../integrations/ports'
import { refuse, succeed } from './answer'
import { AppError } from './app-error'
import { addLiveLine } from './live-line'
import { ADMIN_COOKIE, invitationTokenFrom, PHONE_COOKIE, phoneFrom, SESSION_COOKIE, sessionTokenFrom } from './session'
import type { AdminCaller, Context, Handlers, Services } from './types'

/** For how many seconds a browser keeps each. */
const KEPT = {
  [SESSION_COOKIE]: 90 * 24 * 60 * 60,
  [PHONE_COOKIE]: 365 * 24 * 60 * 60,
  [ADMIN_COOKIE]: 15 * 60,
}
const COOKIE = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const
const MAX_BODY_BYTES = 64 * 1024

/** A handler with its exact types set aside. The contract's schemas check the values instead. */
type AnyHandler = (
  input: unknown,
  context: Omit<Context<EndpointName>, 'caller' | 'invitation'> & {
    caller: Caller | AdminCaller
    invitation: string | null
  },
) => Promise<unknown>

/** Builds every route from the contract, so no route can skip the origin, privacy or shape checks. */
export function createApp(handlers: Handlers, services: Services): Hono {
  const app = new Hono()

  app.onError((error, c) => {
    if (error instanceof AppError) return refuse(c, error.code, error.people)
    if (error instanceof AccountClosed) return refuse(c, 'sign_in_required')
    if (error instanceof CheckNeeded) return refuse(c, 'check_needed')
    if (error instanceof TooLongToShare) return refuse(c, 'too_long_to_share')
    // Even too many tries, because a setting there may be missing.
    services.report(error)
    return refuse(c, error instanceof TooManyTries ? 'too_many_tries' : 'internal')
  })
  app.notFound((c) => refuse(c, 'not_found'))
  app.use(bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => refuse(c, 'body_too_big') }))
  // Before anything that would answer differently where there is something.
  app.use(`${API_VERSION}/admin/*`, async (c: HonoContext, next) => {
    // Also when nobody can look who it is: another answer would say that there is something.
    const mayKnow = await services.admins?.mayKnow(c.req.raw).catch((error: unknown) => {
      services.report(error)
      return false
    })
    if (!mayKnow) return refuse(c, 'not_found')
    return next()
  })
  app.get('/health', async (c) => {
    await services.checkDatabase?.()
    const { version, deployment } = services
    return c.json({ ok: true, ...(version && { version }), ...(deployment && { deployment }) })
  })

  const add = (name: EndpointName) => {
    const endpoint: Endpoint = contract[name]
    const handler = handlers[name] as AnyHandler | undefined
    app.on(endpoint.method, API_VERSION + endpoint.path, async (c) => {
      // HEAD gets what GET would, without the body.
      if (endpoint.method !== 'GET') await checkRequest(c, services.webOrigin)
      const admin = await services.admins?.enter(c.req.raw, endpoint.access)
      const caller = await services.identify(c.req.raw)
      if (!admin) await checkAccess(c, endpoint, caller, services)
      const input = await readInput(c, endpoint)
      if (!handler) throw new AppError('not_ready')

      const sessionToken = sessionTokenFrom(c.req.raw)
      const cookies = new Map<keyof typeof KEPT, string | null>()
      let isThere = false
      const output = await handler(input, {
        caller: admin ?? caller,
        invitation: invitationTokenFrom(c.req.raw),
        sessionToken,
        address: addressOf(c.req.raw),
        phone: phoneFrom(c.req.raw),
        setPhone: (kept) => {
          if (kept !== null) cookies.set(PHONE_COOKIE, kept)
        },
        setSession: (token) => {
          cookies.set(SESSION_COOKIE, token)
        },
        setAdminSession: (token) => {
          cookies.set(ADMIN_COOKIE, token)
        },
        wasThere: () => {
          isThere = true
        },
      })
      const session = cookies.get(SESSION_COOKIE)
      if (session) await services.takeOver?.(caller, sessionToken, session)
      for (const [name, token] of cookies) writeCookie(c, name, token)

      // Parsing drops any field the contract does not declare.
      return succeed(c, endpoint, endpoint.output.parse(output) as object, isThere)
    })
  }
  if (services.lines) addLiveLine(app, services.lines, services)
  for (const [path, names] of addresses()) {
    names.forEach(add)
    refuseOtherMethods(app, path, names)
  }
  return app
}

/** Each address with its requests. `/members/me` comes before `/members/:personId`, or "me" would be taken for an id. */
function addresses(): [string, EndpointName[]][] {
  const byPath = new Map<string, EndpointName[]>()
  for (const name of Object.keys(contract) as EndpointName[]) {
    const { path } = contract[name]
    byPath.set(path, [...(byPath.get(path) ?? []), name])
  }
  // "~" comes after every letter.
  const place = (path: string) => path.replaceAll(/:\w+/g, '~')
  return [...byPath].sort(([one], [other]) => (place(one) < place(other) ? -1 : 1))
}

/** Said about the address alone, before anybody looks at who is asking or whether the thing exists. */
function refuseOtherMethods(app: Hono, path: string, names: EndpointName[]): void {
  const methods = names.map((name): string => contract[name].method)
  const allowed = methods.flatMap((method) => (method === 'GET' ? ['GET', 'HEAD'] : [method]))
  app.all(API_VERSION + path, (c) => {
    c.header('Allow', allowed.join(', '))
    return refuse(c, 'method_not_allowed')
  })
}

/** Stops another website from making changes with a visitor's session. */
async function checkRequest(c: HonoContext, webOrigin: string): Promise<void> {
  if (c.req.header('origin') !== webOrigin) throw new AppError('wrong_origin')
  const [type = ''] = (c.req.header('content-type') ?? '').split(';')
  if (type.trim().toLowerCase() !== 'application/json' && hasBody(c.req.method) && (await c.req.text()) !== '') {
    throw new AppError('json_needed')
  }
}

const hasBody = (method: string) => ['POST', 'PUT', 'PATCH'].includes(method)

async function checkAccess(c: HonoContext, { access }: Endpoint, caller: Caller, services: Services): Promise<void> {
  // Comes first, so a phone in a child's hand is refused whatever isn't made for it, also what is added later.
  checkChildView(access, caller)
  if (access.who === 'anyone' || access.who === 'child_view') return
  if (access.who === 'link_holder') {
    checkLink(caller, access.evenIfUsed)
    return
  }
  if (access.who === 'invitation_holder' || access.who === 'invited_member') {
    if (invitationTokenFrom(c.req.raw) === null) throw new AppError('sign_in_required')
  }
  if (access.who === 'invitation_holder') return
  if (caller.kind !== 'member') throw new AppError('sign_in_required')
  if (access.who === 'member') await checkRules(c, access, caller, services)
}

async function checkRules(
  c: HonoContext,
  { action, thing: kind, param, fields = {} }: Extract<Access, { who: 'member' }>,
  caller: Caller,
  { can }: Services,
): Promise<void> {
  const id = c.req.param(param) ?? ((await readJsonObject(c)) as Record<string, unknown>)[param]
  if (typeof id !== 'string') throw new AppError('invalid_request')
  const mustPass = async (rule: Action) => {
    if (!(await can(caller, rule, { kind, id }))) throw new AppError('not_found')
  }

  // First, so that whoever may not hears that before anything about what they sent.
  await mustPass(action)
  const rules = Object.entries(fields)
  if (rules.length === 0) return
  const sent = await readJsonObject(c)
  for (const rule of new Set(rules.flatMap(([field, one]) => (field in sent ? [one] : [])))) await mustPass(rule)
}

function checkChildView(access: Access, caller: Caller): void {
  if ((caller.kind === 'child') === (access.who === 'child_view')) return
  throw new AppError(caller.kind === 'child' ? 'child_view_open' : 'sign_in_required')
}

function checkLink(caller: Caller, evenIfUsed = false): void {
  if (caller.kind !== 'link') throw new AppError('sign_in_required')
  if (caller.used && !evenIfUsed) throw new AppError('link_unusable')
}

async function readInput(c: HonoContext, endpoint: Endpoint): Promise<unknown> {
  const given = endpoint.method === 'GET' ? c.req.query() : hasBody(endpoint.method) ? await readJsonObject(c) : {}
  // Path parameters come last: they are what checkAccess approved.
  const result = endpoint.input.safeParse({ ...given, ...c.req.param() })
  if (!result.success) throw new AppError(refusalIn(result.error))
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

function writeCookie(c: HonoContext, name: keyof typeof KEPT, token: string | null): void {
  if (token === null) deleteCookie(c, name, COOKIE)
  else setCookie(c, name, token, { ...COOKIE, maxAge: KEPT[name] })
}
