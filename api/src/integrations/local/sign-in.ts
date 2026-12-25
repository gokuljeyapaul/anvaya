import type { DatabasePort, SignInPort } from '../ports'
import { fingerprint, newToken } from '../tokens'
import { hashPassword, passwordMatches } from './secrets'

/** Apart from our own tables, because the live app never has them: Supabase looks after accounts there. */
const TABLES = [
  'create schema if not exists rehearsal',
  `create table if not exists rehearsal.login (
     id uuid primary key default gen_random_uuid(), email text not null unique, password_hash text not null)`,
  `create table if not exists rehearsal.session (
     token_hash text primary key, login_id uuid not null)`,
  // Someone with only a passkey has no login here, only sessions.
  'alter table rehearsal.session drop constraint if exists session_login_id_fkey',
  `create table if not exists rehearsal.reset (
     token_hash text primary key, login_id uuid not null references rehearsal.login,
     expires_at timestamptz not null default now() + interval '1 hour')`,
]
/** An older folder can hold some without a password, from when Google was tried here. Those open nothing. */
const LOGIN = '(select * from rehearsal.login where password_hash is not null) as login'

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
    const [login] = await db.query<{ id: string; passwordHash: string }>(
      `select id, password_hash as "passwordHash" from ${LOGIN} where email = $1`,
      [email],
    )
    return login ?? null
  }

  async function replace(tx: DatabasePort, loginId: string, passwordHash: string): Promise<string | null> {
    const [login] = await tx.query<{ email: string }>(
      'update rehearsal.login set password_hash = $2 where id = $1 returning email',
      [loginId, passwordHash],
    )
    return login?.email ?? null
  }

  return {
    async signUp({ email, password }) {
      const [login] = await db.query<{ id: string }>(
        `insert into rehearsal.login (email, password_hash) values ($1, $2)
         on conflict (email) do nothing returning id`,
        [email, await hashPassword(password)],
      )
      return login ? open(login.id) : null
    },
    async signIn({ email, password }) {
      const login = await find(email)
      return login && (await passwordMatches(password, login.passwordHash)) ? open(login.id) : null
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
      const rows = await db.query(`select 1 from ${LOGIN} where id = $1`, [loginId])
      return rows.length > 0
    },
    async addPassword(loginId, { email, password }, tx = db) {
      const added = await tx.query(
        `insert into rehearsal.login (id, email, password_hash) values ($1, $2, $3)
         on conflict do nothing returning 1`,
        [loginId, email, await hashPassword(password)],
      )
      return added.length > 0
    },
    replacePassword: async (loginId, password, tx = db) => replace(tx, loginId, await hashPassword(password)),
    async prove(loginId, password) {
      const [login] = await db.query<{ email: string; passwordHash: string }>(
        `select email, password_hash as "passwordHash" from ${LOGIN} where id = $1`,
        [loginId],
      )
      return login && (await passwordMatches(password, login.passwordHash)) ? { email: login.email } : null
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
    async endPasswordResets(loginId, tx = db) {
      await tx.query('delete from rehearsal.reset where login_id = $1', [loginId])
    },
    async finishPasswordReset({ token, password }, also = async (_chosen, choose) => (await choose()) !== null) {
      const passwordHash = await hashPassword(password)
      return db.transaction(async (tx) => {
        const [reset] = await tx.query<{ loginId: string; inTime: boolean }>(
          `delete from rehearsal.reset where token_hash = $1
           returning login_id as "loginId", expires_at > now() as "inTime"`,
          [fingerprint(token)],
        )
        if (!reset?.inTime) return false
        const { loginId } = reset
        if (!(await also({ loginId, tx }, () => replace(tx, loginId, passwordHash)))) return false
        await tx.query('delete from rehearsal.session where login_id = $1', [loginId])
        await tx.query('delete from rehearsal.reset where login_id = $1', [loginId])
        return true
      })
    },
  }
}
