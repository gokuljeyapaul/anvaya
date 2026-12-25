import type { PGlite, Transaction } from '@electric-sql/pglite'
import type { DatabasePort, SignInPort } from '../../api/src/integrations/ports'
import { WEB_ORIGIN } from './api'
import { createTestDatabase } from './database'
import { built } from './providers'

/** Made up. */
export const SUPABASE = {
  url: 'https://madeupproject.supabase.co',
  secretKey: `sb_secret_${'made-up-'.repeat(4)}`,
}
export const SUPABASE_SETTINGS = { SUPABASE_URL: SUPABASE.url, SUPABASE_SECRET_KEY: SUPABASE.secretKey }
/** Everything Supabase hands out that must stay on our side. */
export const SUPABASE_TOKEN = 'a-token-from-supabase'

interface Login {
  id: string
  email: string
  password: string
  /** Who made it, when that wasn't us: `google`, for one. */
  from?: string
}

export interface StandInSupabase {
  send: typeof fetch
  logins: Login[]
  /** Every request, as "POST /admin/users". */
  asked: string[]
  /** Replaces every good answer while it is set. */
  answer: (() => Response | Promise<Response>) | null
}

/** Supabase's sign-in service, with only the requests we may make of it. It sends no email, because we do. */
export function createStandInSupabase(): StandInSupabase {
  const logins: Login[] = []
  const asked: string[] = []
  const shown = ({ id, email, from: provider = 'email' }: Login) => ({
    id,
    email,
    aud: 'authenticated',
    email_confirmed_at: 'now',
    app_metadata: { provider, providers: [provider] },
    identities: [{ provider, user_id: id }],
  })
  const refuse = (status: number, error_code: string, about = '') =>
    Response.json({ code: status, error_code, msg: `${error_code} ${about}` }, { status })

  type Answer = (
    body: Partial<Login> & { type?: string; email_confirm?: boolean },
    id: string,
    query: URLSearchParams,
  ) => Response
  const good: Record<string, Answer> = {
    'POST /token?grant_type=password': ({ email = '', password }) => {
      const login = logins.find((one) => one.email === email.toLowerCase())
      if (!login || login.password !== password) return refuse(400, 'invalid_credentials', email)
      const user = shown(login)
      return Response.json({ access_token: SUPABASE_TOKEN, refresh_token: SUPABASE_TOKEN, token_type: 'bearer', user })
    },
    // Its own client library says a login may be given a number we already have.
    'POST /admin/users': ({ id = crypto.randomUUID(), email = '', password = '', email_confirm }) => {
      if (logins.some((one) => one.email === email.toLowerCase())) return refuse(422, 'email_exists', email)
      // Unconfirmed, nobody could sign in.
      if (email_confirm !== true) return refuse(400, 'validation_failed', email)
      if (logins.some((one) => one.id === id)) return refuse(422, 'user_already_exists', id)
      const login = { id, email: email.toLowerCase(), password }
      logins.push(login)
      return Response.json(shown(login))
    },
    'GET /admin/users': (_body, _id, query) => {
      const [page, size] = [Number(query.get('page') ?? 1), Math.min(Number(query.get('per_page') ?? 50), 1000)]
      return Response.json({ users: logins.slice((page - 1) * size, page * size).map(shown), aud: 'authenticated' })
    },
    'POST /admin/generate_link': ({ email = '', type }) => {
      const login = logins.find((one) => one.email === email.toLowerCase())
      if (!login || type !== 'recovery') return refuse(404, 'user_not_found', email)
      return Response.json({
        ...shown(login),
        action_link: `${SUPABASE.url}/${SUPABASE_TOKEN}`,
        hashed_token: SUPABASE_TOKEN,
      })
    },
    'GET /admin/users/:id': (_body, id) => {
      const login = logins.find((one) => one.id === id)
      return login ? Response.json(shown(login)) : refuse(404, 'user_not_found', id)
    },
    'PUT /admin/users/:id': ({ password }, id) => {
      const login = logins.find((one) => one.id === id)
      if (!login) return refuse(404, 'user_not_found', id)
      login.password = password ?? login.password
      return Response.json(shown(login))
    },
    'DELETE /admin/users/:id': (_body, id) => {
      const at = logins.findIndex((one) => one.id === id)
      if (at < 0) return refuse(404, 'user_not_found', id)
      logins.splice(at, 1)
      return Response.json({})
    },
    'POST /logout': () => new Response(null, { status: 204 }),
  }

  function refusal({ url, headers }: Request): Response | null {
    const { origin, pathname } = new URL(url)
    if (origin !== SUPABASE.url || !pathname.startsWith('/auth/v1/')) return new Response(null, { status: 404 })
    if (headers.get('apikey') !== SUPABASE.secretKey) return refuse(401, 'no_authorization')
    // The new kind of key is not a token, and Supabase refuses it as one.
    return headers.get('authorization')?.includes('sb_') ? refuse(401, 'bad_jwt') : null
  }
  async function answer(request: Request, name: string): Promise<Response> {
    const text = await request.text()
    const body = (text === '' ? {} : JSON.parse(text)) as Parameters<Answer>[0]
    const { pathname, searchParams } = new URL(request.url)
    return good[name]?.(body, pathname.split('/').at(-1) ?? '', searchParams) ?? refuse(404, 'not_found')
  }

  const service: StandInSupabase = {
    logins,
    asked,
    answer: null,
    async send(input, init) {
      const request = new Request(input, init)
      const { pathname, search } = new URL(request.url)
      const path = pathname.replace(/^\/auth\/v1/, '').replace(/^\/admin\/users\/[^/]+$/, '/admin/users/:id')
      const name = `${request.method} ${path}${path === '/token' ? search : ''}`
      asked.push(name)
      return service.answer?.() ?? refusal(request) ?? answer(request, name)
    },
  }
  return service
}

/** The same database, as the backend knows it. */
export function portOf(db: PGlite | Transaction): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) => (await db.query<Row>(sql, [...params])).rows,
    transaction: (work) => ('transaction' in db ? db.transaction((tx) => work(portOf(tx))) : work(portOf(db))),
  }
}

export interface OurSignIn {
  db: PGlite
  database: DatabasePort
  signIn: SignInPort
  supabase: StandInSupabase
  /** Our own emails with a link to choose a new password. */
  resets: { to: string; linkUrl: string }[]
}

export async function signsInWithSupabase(): Promise<OurSignIn> {
  const db = await createTestDatabase()
  return { db, ...(await signsInOver(portOf(db))) }
}

export async function signsInOver(database: DatabasePort): Promise<Omit<OurSignIn, 'db'>> {
  const supabase = createStandInSupabase()
  const resets: OurSignIn['resets'] = []
  const create = (await built('integrations/supabase/index.ts', 'createSupabaseSignIn')) as (
    needs: object,
  ) => SignInPort | Promise<SignInPort>
  const signIn = await create({
    ...SUPABASE,
    db: database,
    send: supabase.send,
    webOrigin: WEB_ORIGIN,
    sendReset: (to: string, linkUrl: string) => {
      resets.push({ to, linkUrl })
      return Promise.resolve()
    },
  })
  return { database, signIn, supabase, resets }
}
