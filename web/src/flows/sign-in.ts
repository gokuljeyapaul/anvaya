import type { Person } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import type { Refused } from './page'
import type { Passkeys } from './passkeys'

/** `wrong` never says which of the two was. `no_passkey`: none on this phone, or not one of ours. */
export type SignInTrouble = 'wrong' | 'no_passkey' | 'too_many_tries' | 'offline' | 'failed'

export type SignInState =
  | { show: 'form'; canPasskey: boolean; sending: boolean; trouble: SignInTrouble | null }
  | { show: 'signed_in'; me: Person }

const TROUBLE: Partial<Record<Refused, SignInTrouble>> = {
  wrong_credentials: 'wrong',
  // An email without an @, for one.
  invalid_request: 'wrong',
  too_many_tries: 'too_many_tries',
  offline: 'offline',
}

export interface SignInFlow extends Flow<SignInState> {
  open: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  /** Nothing to type. */
  withPasskey: () => Promise<void>
}

export function createSignIn(call: Call, passkeys: Passkeys): SignInFlow {
  const state = hold<SignInState>({ show: 'form', canPasskey: false, sending: false, trouble: null })
  const change = (more: Partial<Extract<SignInState, { show: 'form' }>>) => {
    const before = state.now()
    if (before.show === 'form') state.set({ ...before, ...more })
  }
  async function enter(ask: () => Promise<Result<Person>>, wrong: SignInTrouble): Promise<void> {
    const before = state.now()
    if (before.show === 'signed_in' || before.sending) return
    change({ sending: true, trouble: null })
    const result = await ask()
    if (result.ok) {
      state.set({ show: 'signed_in', me: result.data })
      return
    }
    const trouble = TROUBLE[result.error] ?? 'failed'
    change({ sending: false, trouble: trouble === 'wrong' ? wrong : trouble })
  }

  return {
    now: state.now,
    watch: state.watch,
    async open() {
      change({ canPasskey: await passkeys.possible() })
    },
    signIn: (email, password) => enter(() => call('signIn', { email: email.trim(), password }), 'wrong'),
    withPasskey: () =>
      enter(async () => {
        const started = await call('startPasskeySignIn', {})
        if (!started.ok) return started
        const passkey = await passkeys.use(started.data.options).catch(() => null)
        return passkey ? call('finishPasskeySignIn', { passkey }) : { ok: false, error: 'wrong_credentials' }
      }, 'no_passkey'),
  }
}
