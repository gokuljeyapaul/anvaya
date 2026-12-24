import type { SignInPort } from '../ports'

interface Login {
  loginId: string
  password: string | null
}

/** An in-memory stand-in for the sign-in service. For tests only: it keeps passwords as they are. */
export function createFakeSignIn(): SignInPort {
  const logins = new Map<string, Login>()
  const sessions = new Map<string, string>()

  const open = (loginId: string) => {
    const sessionToken = crypto.randomUUID()
    sessions.set(sessionToken, loginId)
    return Promise.resolve({ loginId, sessionToken })
  }

  return {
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
    startGoogle: () => Promise.resolve({ url: 'https://google.test/sign-in?state=state-1' }),
    /** The code is the email, so a test can choose who is signing in. */
    async finishGoogle({ code, state }) {
      if (state !== 'state-1') return null
      const login = logins.get(code) ?? { loginId: crypto.randomUUID(), password: null }
      logins.set(code, login)
      return { ...(await open(login.loginId)), name: 'Arjun' }
    },
    sendPasswordReset: () => Promise.resolve(),
    finishPasswordReset: () => Promise.resolve(false),
  }
}
