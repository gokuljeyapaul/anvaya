import type { Call } from '../api/client'
import { entryTrouble, wrongIn } from './entering'
import type { EntryTrouble } from './entering'
import { hold } from './held'
import type { Flow } from './held'

interface Form {
  show: 'form'
  sending: boolean
  trouble: EntryTrouble | null
}

export type ForgottenState =
  /** No email can be sent here, or nobody knows yet. Then say nothing about it. */
  | { show: 'not_offered' }
  | Form
  /** Say only that an email comes if there is an account. Nobody learns here whether there is one. */
  | { show: 'sent' }

export interface ForgottenFlow extends Flow<ForgottenState> {
  open: () => Promise<void>
  ask: (email: string) => Promise<void>
}

export type NewPasswordState =
  /** Used before, too old, or cut off. A new one can be asked for. */
  | { show: 'link_unusable' }
  /** Say before: they are signed out on every phone, and passkeys and the recovery code stop working. */
  | Form
  /** Nobody is signed in by it. */
  | { show: 'chosen' }

export interface NewPasswordFlow extends Flow<NewPasswordState> {
  choose: (password: string) => Promise<void>
}

const FORM: Form = { show: 'form', sending: false, trouble: null }

/** Asking for an email with a link to a new password. */
export function createForgotten(call: Call): ForgottenFlow {
  const state = hold<ForgottenState>({ show: 'not_offered' })
  return {
    now: state.now,
    watch: state.watch,
    async open() {
      const limits = await call('seeLimits', {})
      if (limits.ok && limits.data.newPasswordByEmail && state.now().show === 'not_offered') state.set(FORM)
    },
    async ask(email) {
      const before = state.now()
      if (before.show !== 'form' || before.sending) return
      const trouble = wrongIn({ email })
      state.set({ ...FORM, sending: trouble === null, trouble })
      if (trouble !== null) return
      const asked = await call('requestPasswordReset', { email: email.trim() })
      state.set(asked.ok ? { show: 'sent' } : { ...FORM, trouble: entryTrouble(asked.error) })
    },
  }
}

/** Behind the link from that email. `token` is what follows `#` there. */
export function createNewPassword(call: Call, token: string | null): NewPasswordFlow {
  const state = hold<NewPasswordState>(token === null ? { show: 'link_unusable' } : FORM)
  return {
    now: state.now,
    watch: state.watch,
    async choose(password) {
      const before = state.now()
      if (token === null || before.show !== 'form' || before.sending) return
      const trouble = wrongIn({ password })
      state.set({ ...FORM, sending: trouble === null, trouble })
      if (trouble !== null) return
      const chosen = await call('finishPasswordReset', { token, password })
      if (chosen.ok) state.set({ show: 'chosen' })
      // The password was fine, so only the link can be wrong.
      else if (chosen.error === 'link_unusable' || chosen.error === 'invalid_request')
        state.set({ show: 'link_unusable' })
      else state.set({ ...FORM, trouble: entryTrouble(chosen.error) })
    },
  }
}
