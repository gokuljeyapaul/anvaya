import { NotReady } from '../ports'
import type { DatabasePort, SignInPort } from '../ports'
import { createLogins } from './logins'
import { createService } from './service'
import type { SupabaseNeeds } from './service'
import { createSessions } from './sessions'

export interface SupabaseSignInNeeds extends SupabaseNeeds {
  db: DatabasePort
  webOrigin: string
  sendReset: (email: string, linkUrl: string) => Promise<void>
}

/** Supabase checks passwords. Everything after that is ours, so nobody has to wait for it to be recognised. */
export function createSupabaseSignIn({ db, webOrigin, sendReset, ...supabase }: SupabaseSignInNeeds): SignInPort {
  const logins = createLogins(createService(supabase))
  const sessions = createSessions(db)
  const notReady = () => Promise.reject(new NotReady())

  return {
    async signUp({ email, password }) {
      const login = await logins.add(email, password)
      if (!login) return null
      try {
        return await sessions.open(login.id)
      } catch (error) {
        // Or they would be told for ever that they already have an account.
        await logins.remove(login.id).catch(() => undefined)
        throw error
      }
    },
    async signIn({ email, password }) {
      const login = await logins.check(email, password)
      return login && sessions.open(login.id)
    },
    loginFor: (sessionToken) => sessions.loginFor(sessionToken),
    endSession: (sessionToken) => sessions.end(sessionToken),
    openSession: (loginId) => sessions.open(loginId),
    endSessions: (loginId, but) => sessions.endThoseOf(loginId, but),
    emailOf: async (loginId) => (await logins.find(loginId))?.email ?? null,
    // It knows nobody else.
    hasPassword: async (loginId) => (await logins.find(loginId)) !== null,
    addPassword: (loginId, { email, password }) => logins.addTo(loginId, email, password),
    async prove(loginId, { password }) {
      const login = await logins.find(loginId)
      // Everybody here has a password, so knowing their email is never enough.
      if (!login || password === undefined) return null
      const proven = await logins.check(login.email, password)
      return proven?.id === loginId ? { email: login.email } : null
    },
    async removeLogin(loginId) {
      // First, because it needs nobody else.
      await sessions.endAll(loginId)
      await logins.remove(loginId)
    },
    async removeEveryLogin() {
      await sessions.endEverybodys()
      await logins.removeAll()
    },
    startGoogle: notReady,
    finishGoogle: notReady,
    async sendPasswordReset(email) {
      const login = await logins.findByEmail(email)
      if (!login) return
      await sendReset(login.email, `${webOrigin}/reset-password#${await sessions.newReset(login.id)}`)
    },
    finishPasswordReset: ({ token, password }) =>
      sessions.useReset(token, (loginId) => logins.setPassword(loginId, password)),
  }
}
