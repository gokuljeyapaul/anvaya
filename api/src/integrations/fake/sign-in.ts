import type { SignInPort } from '../ports'

interface Login {
  loginId: string
  password: string
}

export interface FakeSignIn extends SignInPort {
  /** Password reset emails, as the sign-in service would send them. */
  resets: { email: string; token: string }[]
}

/** An in-memory stand-in for the sign-in service. For tests only: it keeps passwords as they are. */
export function createFakeSignIn(): FakeSignIn {
  const logins = new Map<string, Login>()
  const sessions = new Map<string, string>()

  const open = (loginId: string) => {
    const sessionToken = crypto.randomUUID()
    sessions.set(sessionToken, loginId)
    return Promise.resolve({ loginId, sessionToken })
  }

  const resets: FakeSignIn['resets'] = []

  const replace = (loginId: string, password: string) => {
    const [email, login] = [...logins].find(([, one]) => one.loginId === loginId) ?? []
    if (login) login.password = password
    return Promise.resolve(email ?? null)
  }

  return {
    resets,
    signUp({ email, password }) {
      if (logins.has(email)) return Promise.resolve(null)
      const login = { loginId: crypto.randomUUID(), password }
      logins.set(email, login)
      return open(login.loginId)
    },
    signIn({ email, password }) {
      const login = logins.get(email)
      return login?.password === password ? open(login.loginId) : Promise.resolve(null)
    },
    loginFor(sessionToken) {
      const loginId = sessions.get(sessionToken)
      return Promise.resolve(loginId === undefined ? null : { loginId })
    },
    endSession(sessionToken) {
      sessions.delete(sessionToken)
      return Promise.resolve()
    },
    openSession: open,
    endSessions(loginId, but) {
      for (const [session, owner] of sessions) if (owner === loginId && session !== but) sessions.delete(session)
      return Promise.resolve()
    },
    hasPassword: (loginId) => Promise.resolve([...logins.values()].some((one) => one.loginId === loginId)),
    addPassword(loginId, { email, password }) {
      const isTaken = logins.has(email) || [...logins.values()].some((one) => one.loginId === loginId)
      if (!isTaken) logins.set(email, { loginId, password })
      return Promise.resolve(!isTaken)
    },
    replacePassword: replace,
    emailOf(loginId) {
      const found = [...logins].find(([, login]) => login.loginId === loginId)
      return Promise.resolve(found?.[0] ?? null)
    },
    prove(loginId, password) {
      const found = [...logins].find(([, login]) => login.loginId === loginId && login.password === password)
      return Promise.resolve(found ? { email: found[0] } : null)
    },
    removeLogin(loginId) {
      for (const [email, login] of logins) if (login.loginId === loginId) logins.delete(email)
      for (const [session, owner] of sessions) if (owner === loginId) sessions.delete(session)
      return Promise.resolve()
    },
    removeEveryLogin() {
      for (const all of [logins, sessions]) all.clear()
      resets.length = 0
      return Promise.resolve()
    },
    sendPasswordReset(email) {
      if (logins.has(email)) resets.push({ email, token: crypto.randomUUID() })
      return Promise.resolve()
    },
    endPasswordResets(loginId) {
      const others = resets.filter(({ email }) => logins.get(email)?.loginId !== loginId)
      resets.splice(0, resets.length, ...others)
      return Promise.resolve()
    },
    async finishPasswordReset({ token, password }, also = async (_chosen, choose) => (await choose()) !== null) {
      const index = resets.findIndex((reset) => reset.token === token)
      const [reset] = index < 0 ? [] : resets.splice(index, 1)
      const login = reset && logins.get(reset.email)
      if (!login) return false
      const { loginId } = login
      if (!(await also({ loginId, tx: null }, () => replace(loginId, password)))) return false
      for (const [session, owner] of sessions) if (owner === loginId) sessions.delete(session)
      return true
    },
  }
}
