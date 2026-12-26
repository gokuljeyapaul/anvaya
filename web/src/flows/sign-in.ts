import type { Person } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import type { Refused } from './page'

/** `wrong` never says which of the two was. */
export type SignInTrouble = 'wrong' | 'too_many_tries' | 'offline' | 'failed'

export type SignInState =
  { show: 'form'; sending: boolean; trouble: SignInTrouble | null } | { show: 'signed_in'; me: Person }

const TROUBLE: Partial<Record<Refused, SignInTrouble>> = {
  wrong_credentials: 'wrong',
  // An email without an @, for one.
  invalid_request: 'wrong',
  too_many_tries: 'too_many_tries',
  offline: 'offline',
}

export interface SignInFlow extends Flow<SignInState> {
  signIn: (email: string, password: string) => Promise<void>
}

export function createSignIn(call: Call): SignInFlow {
  const state = hold<SignInState>({ show: 'form', sending: false, trouble: null })
  return {
    now: state.now,
    watch: state.watch,
    async signIn(email, password) {
      const before = state.now()
      if (before.show === 'signed_in' || before.sending) return
      state.set({ show: 'form', sending: true, trouble: null })
      const result = await call('signIn', { email: email.trim(), password })
      state.set(
        result.ok
          ? { show: 'signed_in', me: result.data }
          : { show: 'form', sending: false, trouble: TROUBLE[result.error] ?? 'failed' },
      )
    },
  }
}
