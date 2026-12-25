import type { SignInPort } from '../ports'

interface Login {
  loginId: string
  password: string | null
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
    hasPassword: (loginId) =>
      Promise.resolve([...logins.values()].some((one) => one.loginId === loginId && one.password !== null)),
    addPassword(loginId, { email, password }) {
      const isTaken = logins.has(email) || [...logins.values()].some((one) => one.loginId === loginId)
      if (!isTaken) logins.set(email, { loginId, password })
      return Promise.resolve(!isTaken)
    },
    startGoogle: () => Promise.resolve({ url: 'https://google.test/sign-in?state=state-1' }),
    /** The code is the email, so a test can choose who is signing in. */
    async finishGoogle({ code, state }) {
      if (state !== 'state-1') return null
      const login = logins.get(code) ?? { loginId: crypto.randomUUID(), password: null }
      logins.set(code, login)
      return { ...(await open(login.loginId)), name: 'Arjun' }
    },
    emailOf(loginId) {
      const found = [...logins].find(([, login]) => login.loginId === loginId)
      return Promise.resolve(found?.[0] ?? null)
    },
    prove(loginId, { password, email }) {
      const [known, login] = [...logins].find(([, one]) => one.loginId === loginId) ?? []
      if (known === undefined || !login) return Promise.resolve(null)
      const isRight = login.password === null ? email === known : password === login.password
      return Promise.resolve(isRight ? { email: known } : null)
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
    finishPasswordReset({ token, password }) {
      const index = resets.findIndex((reset) => reset.token === token)
      const [reset] = index < 0 ? [] : resets.splice(index, 1)
      const login = reset && logins.get(reset.email)
      if (!login) return Promise.resolve(false)
      login.password = password
      for (const [session, loginId] of sessions) if (loginId === login.loginId) sessions.delete(session)
      return Promise.resolve(true)
    },
  }
}
