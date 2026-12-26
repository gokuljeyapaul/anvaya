import type { Language } from '@anvaya/shared'
import type { Call } from '../api/client'
import { entryTrouble, withNewPasskey, wrongIn } from './entering'
import type { EntryTrouble } from './entering'
import { hold } from './held'
import type { Flow } from './held'
import type { Passkeys } from './passkeys'

export type SignUpState =
  | { show: 'form'; canPasskey: boolean; sending: boolean; trouble: EntryTrouble | null }
  /** The way back in without this phone. It is shown only now, so ask them to write it down. */
  | { show: 'recovery_code'; code: string }
  | { show: 'signed_in' }

interface Newcomer {
  name: string
  language: Language
}

export interface SignUpFlow extends Flow<SignUpState> {
  open: () => Promise<void>
  withPassword: (newcomer: Newcomer & { email: string; password: string }) => Promise<void>
  withPasskey: (newcomer: Newcomer) => Promise<void>
  /** They have the code. */
  writtenDown: () => void
}

export function createSignUp(call: Call, passkeys: Passkeys): SignUpFlow {
  const state = hold<SignUpState>({ show: 'form', canPasskey: false, sending: false, trouble: null })
  const change = (more: Partial<Extract<SignUpState, { show: 'form' }>>) => {
    const before = state.now()
    if (before.show === 'form') state.set({ ...before, ...more })
  }
  /** False when something is on its way already, or can't be right. */
  function begins(typed: Parameters<typeof wrongIn>[0]): boolean {
    const before = state.now()
    if (before.show !== 'form' || before.sending) return false
    const trouble = wrongIn(typed)
    change({ sending: trouble === null, trouble })
    return trouble === null
  }

  return {
    now: state.now,
    watch: state.watch,
    async open() {
      change({ canPasskey: await passkeys.possible() })
    },
    async withPassword({ name, email, password, language }) {
      if (!begins({ name, email, password })) return
      const made = await call('signUp', { name: name.trim(), email: email.trim(), password, language })
      if (made.ok) state.set({ show: 'signed_in' })
      else change({ sending: false, trouble: entryTrouble(made.error) })
    },
    async withPasskey({ name, language }) {
      if (!begins({ name })) return
      const newcomer = { name: name.trim(), language }
      const made = await withNewPasskey(
        passkeys,
        () => call('startPasskeyAccount', newcomer),
        (passkey) => call('finishPasskeyAccount', { ...newcomer, ...passkey }),
      )
      if (made.ok) state.set({ show: 'recovery_code', code: made.data.recoveryCode })
      else change({ sending: false, trouble: entryTrouble(made.error) })
    },
    writtenDown() {
      if (state.now().show === 'recovery_code') state.set({ show: 'signed_in' })
    },
  }
}
