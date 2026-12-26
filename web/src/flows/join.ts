import type { Output, Person } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { entryTrouble, withNewPasskey, wrongIn } from './entering'
import type { EntryTrouble } from './entering'
import { hold } from './held'
import type { Flow } from './held'
import type { Refused } from './page'
import type { Passkeys } from './passkeys'

export type Invitation = Output<'seeInvitation'>

export type JoinState =
  | { show: 'loading' }
  | { show: 'offline' }
  | { show: 'failed' }
  /** Used already, too old, or taken back. */
  | { show: 'link_unusable' }
  | {
      show: 'invitation'
      /** Ask for an email only when `needsEmail`. */
      invitation: Invitation
      /** Whoever is signed in on this phone. They only `accept`. */
      me: Person | null
      canPasskey: boolean
      sending: boolean
      trouble: EntryTrouble | null
    }
  /** The way back in without this phone. It is shown only now, so ask them to write it down. */
  | { show: 'recovery_code'; code: string }
  | { show: 'joined' }
  | { show: 'declined' }

export interface JoinFlow extends Flow<JoinState> {
  /** Also after somebody who has an account signed in on top of this page. */
  open: () => Promise<void>
  withPassword: (login: { email: string; password: string }) => Promise<void>
  withPasskey: () => Promise<void>
  accept: () => Promise<void>
  decline: () => Promise<void>
  /** They have the code. */
  writtenDown: () => void
}

type Invited = Extract<JoinState, { show: 'invitation' }>

/** `call` is made with the secret as its `invitationToken`. */
export function createJoin(call: Call, passkeys: Passkeys): JoinFlow {
  const state = hold<JoinState>({ show: 'loading' })

  /** One thing at a time. Afterwards the page shows what came of it. */
  async function attempt<T>(
    ask: (invited: Invited) => Promise<Result<T> | { ok: false; error: 'no_passkey' }>,
    next: (made: T) => JoinState,
  ): Promise<void> {
    const before = state.now()
    if (before.show !== 'invitation' || before.sending) return
    state.set({ ...before, sending: true, trouble: null })
    const made = await ask(before)
    if (made.ok) state.set(next(made.data))
    else if (made.error === 'link_unusable') state.set({ show: 'link_unusable' })
    // They were signed out meanwhile, and can sign in again or join anew.
    else if (made.error === 'sign_in_required') state.set({ ...before, me: null })
    else state.set({ ...before, sending: false, trouble: entryTrouble(made.error) })
  }

  return {
    now: state.now,
    watch: state.watch,
    async open() {
      const { show } = state.now()
      if (show === 'recovery_code' || show === 'joined' || show === 'declined') return
      if (show !== 'invitation') state.set({ show: 'loading' })
      const [invitation, me, canPasskey] = await Promise.all([
        call('seeInvitation', {}),
        call('seeProfile', {}),
        passkeys.possible(),
      ])
      if (invitation.ok) {
        const seen = { invitation: invitation.data, me: me.ok ? me.data : null, canPasskey }
        state.set({ show: 'invitation', ...seen, sending: false, trouble: null })
      } else state.set({ show: whyNoInvitation(invitation.error) })
    },
    async withPassword({ email, password }) {
      const before = state.now()
      if (before.show !== 'invitation' || before.sending) return
      const login = before.invitation.needsEmail ? { email: email.trim(), password } : { password }
      const trouble = wrongIn(login)
      if (trouble) state.set({ ...before, trouble })
      else
        await attempt(
          () => call('join', login),
          () => ({ show: 'joined' }),
        )
    },
    withPasskey: () =>
      attempt(
        () =>
          withNewPasskey(
            passkeys,
            () => call('startPasskeyJoin', {}),
            (made) => call('finishPasskeyJoin', made),
          ),
        ({ recoveryCode }) => ({ show: 'recovery_code', code: recoveryCode }),
      ),
    accept: () =>
      attempt(
        () => call('acceptInvitation', {}),
        () => ({ show: 'joined' }),
      ),
    decline: () =>
      attempt(
        () => call('declineInvitation', {}),
        () => ({ show: 'declined' }),
      ),
    writtenDown() {
      if (state.now().show === 'recovery_code') state.set({ show: 'joined' })
    },
  }
}

function whyNoInvitation(error: Refused): 'link_unusable' | 'offline' | 'failed' {
  if (error === 'link_unusable' || error === 'sign_in_required') return 'link_unusable'
  return error === 'offline' ? 'offline' : 'failed'
}
