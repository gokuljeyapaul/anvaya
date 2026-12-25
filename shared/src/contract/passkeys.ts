import { z } from 'zod'
import { endpoints } from '../endpoint'
import { PasskeyId } from '../ids'
import { Email, Language, Name, Password, Person } from '../models'
import { Change, Entered, NewPasskey, Passkey, PasskeyOptions, UsedPasskey } from '../passkey'
import { anyone, Done, none, signedIn, Token } from './parts'

export const Asked = z.object({ options: PasskeyOptions })
const Account = z.object({ name: Name, language: Language })
/** `passkeyName` is how its owner tells it from their others, such as "The big tablet". */
const Made = z.object({ passkeyName: Name, passkey: NewPasskey })
const RecoveryCode = z.string().min(1).max(100)
const Proof = z.union([
  z.strictObject({ password: z.string().min(1).max(128) }),
  z.strictObject({ passkey: UsedPasskey }),
])
export const Proven = z.object({ proof: Proof })

/**
 * Coming in without typing a password. Each start gives what the phone has to sign, once and for 5 minutes, and its
 * finish takes the answer.
 */
export const passkeys = endpoints({
  startPasskeyAccount: {
    method: 'POST',
    path: '/accounts/passkey',
    access: anyone,
    input: Account,
    output: Asked,
  },
  finishPasskeyAccount: {
    method: 'POST',
    path: '/accounts/passkey/finish',
    access: anyone,
    input: Account.extend(Made.shape),
    output: Entered,
  },
  startPasskeySignIn: { method: 'POST', path: '/sessions/passkey', access: anyone, input: none, output: Asked },
  finishPasskeySignIn: {
    method: 'POST',
    path: '/sessions/passkey/finish',
    access: anyone,
    input: z.object({ passkey: UsedPasskey }),
    output: Person,
  },
  startPasskeyJoin: {
    method: 'POST',
    path: '/invitations/join/passkey',
    access: anyone,
    input: z.object({ token: Token }),
    output: Asked,
  },
  finishPasskeyJoin: {
    method: 'POST',
    path: '/invitations/join/passkey/finish',
    access: anyone,
    input: Made.extend({ token: Token }),
    output: Entered,
  },

  /** For someone who has lost every way in, but not their code. It puts a passkey on the phone they hold now. */
  startRecovery: {
    method: 'POST',
    path: '/recoveries',
    access: anyone,
    input: z.object({ code: RecoveryCode }),
    output: Asked,
  },
  finishRecovery: {
    method: 'POST',
    path: '/recoveries/finish',
    access: anyone,
    input: Made.extend({ code: RecoveryCode }),
    output: Entered,
  },

  // Changing a way in. An open session is not enough for any of these.
  startProof: {
    method: 'POST',
    path: '/me/proofs',
    access: signedIn,
    input: z.object({ for: Change }),
    output: Asked,
  },
  seeWaysIn: {
    method: 'GET',
    path: '/me/ways-in',
    access: signedIn,
    input: none,
    /** The passkeys come oldest first. */
    output: z.object({ passkeys: z.array(Passkey), hasPassword: z.boolean(), hasRecoveryCode: z.boolean() }),
  },
  startPasskey: { method: 'POST', path: '/me/passkeys', access: signedIn, input: Proven, output: Asked },
  finishPasskey: { method: 'POST', path: '/me/passkeys/finish', access: signedIn, input: Made, output: Passkey },
  removePasskey: {
    method: 'DELETE',
    path: '/me/passkeys/:passkeyId',
    access: signedIn,
    input: Proven.extend({ passkeyId: PasskeyId }),
    output: Done,
  },
  /** For someone who has none yet. */
  addPassword: {
    method: 'PUT',
    path: '/me/password',
    access: signedIn,
    input: Proven.extend({ email: Email, password: Password }),
    output: Done,
  },
  /** Takes the place of the last one. */
  newRecoveryCode: {
    method: 'POST',
    path: '/me/recovery-codes',
    access: signedIn,
    input: Proven,
    output: z.object({ recoveryCode: z.string() }),
  },
})
