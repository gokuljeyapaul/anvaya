import type { Change, Output, PasskeyId, RequestInput } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { wrongIn } from './entering'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import type { PageTrouble, Refused } from './page'
import type { Passkeys } from './passkeys'

export type WaysInTrouble =
  /** The password or passkey that proves it's them. For a first password, also an email that has an account already. */
  | 'wrong'
  | 'email'
  | 'password_too_short'
  | 'password_too_long'
  /** The phone made none, or they said no when it asked. */
  | 'no_passkey'
  /** Nobody could come in any more. Let them add another way first. */
  | 'last_way_in'
  | 'too_many_tries'
  | PageTrouble

export type Did = 'added_passkey' | 'removed_passkey' | 'saved_password' | 'signed_out_others'

export type WaysInState =
  | { show: 'loading' }
  | { show: PageTrouble }
  | ({
      show: 'ways'
      /** Whether this phone can keep one. */
      canPasskey: boolean
      /** What shows that it's them. For `password`, ask for it before each change, and give it as `proof`. */
      provesBy: 'password' | 'passkey'
      doing: boolean
      did: Did | null
      trouble: WaysInTrouble | null
    } & Output<'seeWaysIn'>)
  /** The way back in without this phone. The one from before no longer works, and this is shown only now. */
  | { show: 'recovery_code'; code: string }

/** Every `proof` is the password they have now. It isn't used while `provesBy` is `passkey`: then the phone asks them. */
export interface WaysInFlow extends Flow<WaysInState> {
  open: () => Promise<void>
  /** They begin a change, or leave one. What was said about the last one goes. */
  startAgain: () => void
  /** A passkey on this phone. */
  addPasskey: (proof?: string) => Promise<void>
  /** Also ends the recovery code, so offer `newCode` right after it. */
  removePasskey: (passkeyId: PasskeyId, proof?: string) => Promise<void>
  /** The first needs an email. One in place of the last signs out every other phone, so say that before. */
  savePassword: (typed: { email?: string; password: string }, proof?: string) => Promise<void>
  newCode: (proof?: string) => Promise<void>
  writtenDown: () => Promise<void>
  signOutOthers: () => Promise<void>
}

type Proof = RequestInput<'startPasskey'>['proof']
type Answer<T> = Result<T> | { ok: false; error: 'no_passkey' }

const TROUBLE: Partial<Record<Refused | 'no_passkey', WaysInTrouble>> = {
  wrong_credentials: 'wrong',
  no_passkey: 'no_passkey',
  last_way_in: 'last_way_in',
  password_too_long: 'password_too_long',
  too_many_tries: 'too_many_tries',
}
const troubleOf = (error: Refused | 'no_passkey') =>
  TROUBLE[error] ?? (error === 'no_passkey' ? 'failed' : troubleWith(error))

const NO_PASSKEY = { ok: false, error: 'no_passkey' } as const

export function createWaysIn(call: Call, passkeys: Passkeys): WaysInFlow {
  const state = hold<WaysInState>({ show: 'loading' })
  const change = (more: Partial<Omit<Extract<WaysInState, { show: 'ways' }>, 'show'>>) => {
    const before = state.now()
    if (before.show === 'ways') state.set({ ...before, ...more })
  }

  async function load(did: Did | null = null): Promise<void> {
    const [canPasskey, ways] = [await passkeys.possible(), await call('seeWaysIn', {})]
    if (!ways.ok) {
      state.set({ show: troubleWith(ways.error) })
      return
    }
    const provesBy = ways.data.hasPassword ? 'password' : 'passkey'
    state.set({ show: 'ways', ...ways.data, canPasskey, provesBy, doing: false, did, trouble: null })
  }

  async function prove(change: Change, password: string): Promise<Answer<Proof>> {
    const now = state.now()
    if (now.show === 'ways' && now.provesBy === 'password') return { ok: true, data: { password } }
    const started = await call('startProof', { for: change })
    if (!started.ok) return started
    const passkey = await passkeys.use(started.data.options).catch(() => null)
    return passkey ? { ok: true, data: { passkey } } : NO_PASSKEY
  }

  /** `ask` gives the new recovery code, if there is one to show. */
  async function does(ask: () => Promise<Answer<string | null>>, did: Did | null): Promise<void> {
    const before = state.now()
    if (before.show !== 'ways' || before.doing) return
    change({ doing: true, did: null, trouble: null })
    const done = await ask()
    if (!done.ok) change({ doing: false, trouble: troubleOf(done.error) })
    else if (done.data === null) await load(did)
    else {
      afterCode = did
      state.set({ show: 'recovery_code', code: done.data })
    }
  }
  let afterCode: Did | null = null

  async function proven<T>(
    what: Change,
    password: string,
    ask: (proof: Proof) => Promise<Answer<T>>,
    codeIn: (answer: T) => string | null = () => null,
  ): Promise<Answer<string | null>> {
    const proof = await prove(what, password)
    if (!proof.ok) return proof
    const answer = await ask(proof.data)
    return answer.ok ? { ok: true, data: codeIn(answer.data) } : answer
  }

  async function putOnThisPhone(proof: Proof): Promise<Answer<unknown>> {
    const started = await call('startPasskey', { proof })
    if (!started.ok) return started
    const passkey = await passkeys.create(started.data.options).catch(() => null)
    return passkey ? call('finishPasskey', { passkeyName: passkeys.deviceName(), passkey }) : NO_PASSKEY
  }

  return {
    now: state.now,
    watch: state.watch,
    async open() {
      // A code that is on the screen would be gone for good.
      if (state.now().show !== 'recovery_code') await load()
    },
    startAgain() {
      change({ did: null, trouble: null })
    },
    addPasskey: (proof = '') => does(() => proven('add_passkey', proof, putOnThisPhone), 'added_passkey'),
    removePasskey: (passkeyId, proof = '') =>
      does(
        () => proven('remove_passkey', proof, (shown) => call('removePasskey', { passkeyId, proof: shown })),
        'removed_passkey',
      ),
    async savePassword({ email: typed, password }, proof = '') {
      const now = state.now()
      if (now.show !== 'ways') return
      const email = now.hasPassword ? undefined : (typed ?? '').trim()
      const trouble = wrongIn({ password, ...(email !== undefined && { email }) })
      if (trouble) {
        change({ did: null, trouble: trouble as WaysInTrouble })
        return
      }
      const login = { password, ...(email !== undefined && { email }) }
      await does(
        () =>
          proven(
            'add_password',
            proof,
            (shown) => call('addPassword', { ...login, proof: shown }),
            ({ recoveryCode }) => recoveryCode,
          ),
        'saved_password',
      )
    },
    newCode: (proof = '') =>
      does(
        () =>
          proven(
            'new_recovery_code',
            proof,
            (shown) => call('newRecoveryCode', { proof: shown }),
            ({ recoveryCode }) => recoveryCode,
          ),
        null,
      ),
    writtenDown: () => load(afterCode),
    signOutOthers: () =>
      does(async () => {
        const done = await call('signOutOthers', {})
        return done.ok ? { ok: true, data: null } : done
      }, 'signed_out_others'),
  }
}
