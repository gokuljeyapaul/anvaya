import type { DatabasePort, SignInPort } from '../ports'
import { fingerprint, newToken } from '../tokens'
import { hashPassword, passwordMatches } from './secrets'

/** Apart from our own tables, because the live app never has them: Supabase looks after accounts there. */
const TABLES = [
  'create schema if not exists rehearsal',
  `create table if not exists rehearsal.login (
     id uuid primary key default gen_random_uuid(), email text not null unique, password_hash text)`,
  `create table if not exists rehearsal.session (
     token_hash text primary key, login_id uuid not null)`,
  // Someone with only a passkey has no login here, only sessions.
  'alter table rehearsal.session drop constraint if exists session_login_id_fkey',
  `create table if not exists rehearsal.reset (
     token_hash text primary key, login_id uuid not null references rehearsal.login,
     expires_at timestamptz not null default now() + interval '1 hour')`,
]
const GOOGLE_STATE = 'rehearsal'

export interface RehearsalSignInNeeds {
  db: DatabasePort
  webOrigin: string
  sendReset: (email: string, linkUrl: string) => Promise<void>
}

/** Accounts for made-up people, on the build machine only. */
export async function createRehearsalSignIn({ db, webOrigin, sendReset }: RehearsalSignInNeeds): Promise<SignInPort> {
  for (const table of TABLES) await db.query(table)

  async function open(loginId: string) {
    const sessionToken = newToken()
    await db.query('insert into rehearsal.session (token_hash, login_id) values ($1, $2)', [
      fingerprint(sessionToken),
      loginId,
    ])
    return { loginId, sessionToken }
  }

  async function find(email: string) {
    const [login] = await db.query<{ id: string; passwordHash: string | null }>(
      'select id, password_hash as "passwordHash" from rehearsal.login where email = $1',
      [email],
    )
    return login ?? null
  }

  async function add(email: string, passwordHash: string | null) {
    const [login] = await db.query<{ id: string }>(
      `insert into rehearsal.login (email, password_hash) values ($1, $2)
       on conflict (email) do nothing returning id`,
      [email, passwordHash],
    )
    return login ?? null
  }

  return {
    async signUp({ email, password }) {
      const login = await add(email, await hashPassword(password))
      return login && open(login.id)
    },
    async signIn({ email, password }) {
      const login = await find(email)
      return login?.passwordHash && (await passwordMatches(password, login.passwordHash)) ? open(login.id) : null
    },
    async loginFor(sessionToken) {
      const [session] = await db.query<{ loginId: string }>(
        'select login_id as "loginId" from rehearsal.session where token_hash = $1',
        [fingerprint(sessionToken)],
      )
      return session ?? null
    },
    async endSession(sessionToken) {
      await db.query('delete from rehearsal.session where token_hash = $1', [fingerprint(sessionToken)])
    },
    openSession: open,
    async endSessions(loginId, but) {
      await db.query('delete from rehearsal.session where login_id = $1 and token_hash is distinct from $2', [
        loginId,
        but === undefined ? null : fingerprint(but),
      ])
    },
    async emailOf(loginId) {
      const [login] = await db.query<{ email: string }>('select email from rehearsal.login where id = $1', [loginId])
      return login?.email ?? null
    },
    async hasPassword(loginId) {
      const rows = await db.query('select 1 from rehearsal.login where id = $1 and password_hash is not null', [
        loginId,
      ])
      return rows.length > 0
    },
    async addPassword(loginId, { email, password }) {
      const added = await db.query(
        `insert into rehearsal.login (id, email, password_hash) values ($1, $2, $3)
         on conflict do nothing returning 1`,
        [loginId, email, await hashPassword(password)],
      )
      return added.length > 0
    },
    async prove(loginId, { password, email }) {
      const [login] = await db.query<{ email: string; passwordHash: string | null }>(
        'select email, password_hash as "passwordHash" from rehearsal.login where id = $1',
        [loginId],
      )
      if (!login) return null
      const { passwordHash } = login
      const isRight =
        passwordHash === null
          ? email === login.email
          : password !== undefined && (await passwordMatches(password, passwordHash))
      return isRight ? { email: login.email } : null
    },
    removeLogin: (loginId) =>
      db.transaction(async (tx) => {
        await tx.query('delete from rehearsal.session where login_id = $1', [loginId])
        await tx.query('delete from rehearsal.reset where login_id = $1', [loginId])
        await tx.query('delete from rehearsal.login where id = $1', [loginId])
      }),
    async removeEveryLogin() {
      await db.query('truncate rehearsal.session, rehearsal.reset, rehearsal.login')
    },
    /** Comes straight back to the website, as if someone had just chosen their Google account. */
    startGoogle: () =>
      Promise.resolve({ url: `${webOrigin}/sign-in/google?code=google%40example.com&state=${GOOGLE_STATE}` }),
    /** The code is the email, so whoever is trying it out can choose who signs in. */
    async finishGoogle({ code: email, state }) {
      if (state !== GOOGLE_STATE) return null
      const login = (await add(email, null)) ?? (await find(email))
      return login && { ...(await open(login.id)), name: 'Arjun' }
    },
    async sendPasswordReset(email) {
      const login = await find(email)
      if (!login) return
      const token = newToken()
      await db.query('insert into rehearsal.reset (token_hash, login_id) values ($1, $2)', [
        fingerprint(token),
        login.id,
      ])
      await sendReset(email, `${webOrigin}/reset-password#${token}`)
    },
    async finishPasswordReset({ token, password }) {
      const passwordHash = await hashPassword(password)
      return db.transaction(async (tx) => {
        const [reset] = await tx.query<{ loginId: string; inTime: boolean }>(
          `delete from rehearsal.reset where token_hash = $1
           returning login_id as "loginId", expires_at > now() as "inTime"`,
          [fingerprint(token)],
        )
        if (!reset?.inTime) return false
        await tx.query('update rehearsal.login set password_hash = $2 where id = $1', [reset.loginId, passwordHash])
        await tx.query('delete from rehearsal.session where login_id = $1', [reset.loginId])
        await tx.query('delete from rehearsal.reset where login_id = $1', [reset.loginId])
        return true
      })
    },
  }
}
