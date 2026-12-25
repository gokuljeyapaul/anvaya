import { z } from 'zod'
import { endpoints } from '../endpoint'
import { PasskeyId } from '../ids'
import { Email, Language, NewName, Password, Person, Timestamp } from '../models'
import { Change, Entered, NewPasskey, Passkey, PasskeyOptions, UsedPasskey } from '../passkey'
import { anyone, Done, invitationHolder, none, Proof, Proven, signedIn } from './parts'

export const Asked = z.object({ options: PasskeyOptions })
const Account = z.object({ name: NewName, language: Language })
/** `passkeyName` is how its owner tells it from their others, such as "The big tablet". */
const Made = z.object({ passkeyName: NewName, passkey: NewPasskey })
const RecoveryCode = z.string().min(1).max(100)

/**
 * Coming in without typing a password. Each start gives what the phone has to sign, once and for 5 minutes, and its
 * finish takes the answer.
 */
export const passkeys = endpoints({
  startPasskeyAccount: {
    method: 'POST',
    path: '/accounts/passkey/options',
    summary: 'Get what a phone signs to open an account with a passkey',
    tag: 'Passkeys',
    statuses: [200],
    access: anyone,
    input: Account,
    output: Asked,
  },
  finishPasskeyAccount: {
    method: 'POST',
    path: '/accounts/passkey',
    summary: 'Open an account with a passkey',
    tag: 'Passkeys',
    statuses: [201],
    access: anyone,
    input: Account.extend(Made.shape),
    output: Entered,
  },
  startPasskeySignIn: {
    method: 'POST',
    path: '/sessions/passkey/options',
    summary: 'Get what a phone signs to sign in with a passkey',
    tag: 'Passkeys',
    statuses: [200],
    access: anyone,
    input: none,
    output: Asked,
  },
  finishPasskeySignIn: {
    method: 'POST',
    path: '/sessions/passkey',
    summary: 'Sign in with a passkey',
    tag: 'Passkeys',
    statuses: [200],
    access: anyone,
    input: z.object({ passkey: UsedPasskey }),
    output: Person,
  },
  startPasskeyJoin: {
    method: 'POST',
    path: '/invitation/accounts/passkey/options',
    summary: 'Get what a phone signs to join with a passkey',
    tag: 'Passkeys',
    statuses: [200],
    access: invitationHolder,
    input: none,
    output: Asked,
  },
  finishPasskeyJoin: {
    method: 'POST',
    path: '/invitation/accounts/passkey',
    summary: 'Join from an invitation, with a new account and a passkey',
    tag: 'Passkeys',
    statuses: [201],
    access: invitationHolder,
    input: Made,
    output: Entered,
  },

  /** For someone who has lost every way in, but not their code. It puts a passkey on the phone they hold now. */
  startRecovery: {
    method: 'POST',
    path: '/recoveries/options',
    summary: 'Get what a phone signs to come back with a recovery code',
    tag: 'Passkeys',
    statuses: [200],
    access: anyone,
    input: z.object({ code: RecoveryCode }),
    output: Asked,
  },
  finishRecovery: {
    method: 'POST',
    path: '/recoveries',
    summary: 'Come back with a recovery code, and a passkey on this phone',
    tag: 'Passkeys',
    statuses: [200],
    access: anyone,
    input: Made.extend({ code: RecoveryCode }),
    output: Entered,
  },

  // Changing a way in, or closing something for good. An open session is not enough for any of these.
  startProof: {
    method: 'POST',
    path: '/me/proofs',
    summary: 'Get what a phone signs before a way in is changed, or an account or a circle closed',
    tag: 'Passkeys',
    statuses: [200],
    access: signedIn,
    input: z.object({ for: Change }),
    output: Asked,
  },
  seeWaysIn: {
    method: 'GET',
    path: '/me/ways-in',
    summary: 'See your own ways to sign in',
    tag: 'Passkeys',
    statuses: [200],
    access: signedIn,
    input: none,
    /** The passkeys come oldest first. */
    output: z.object({
      passkeys: z.array(Passkey),
      hasPassword: z.boolean(),
      hasRecoveryCode: z.boolean(),
      /** So that its owner sees one that somebody else made. */
      recoveryCodeMadeAt: Timestamp.nullable(),
    }),
  },
  startPasskey: {
    method: 'POST',
    path: '/me/passkeys/options',
    summary: 'Get what a phone signs to add a passkey',
    tag: 'Passkeys',
    statuses: [200],
    access: signedIn,
    input: Proven,
    output: Asked,
  },
  finishPasskey: {
    method: 'POST',
    path: '/me/passkeys',
    summary: 'Add a passkey',
    tag: 'Passkeys',
    statuses: [201],
    access: signedIn,
    input: Made,
    output: Passkey,
  },
  /** Ends the recovery code too, because whoever has the lost phone may have made it. */
  removePasskey: {
    method: 'POST',
    path: '/me/passkeys/:passkeyId/closure',
    summary: 'Remove one of your passkeys',
    tag: 'Passkeys',
    statuses: [204],
    access: signedIn,
    input: Proven.extend({ passkeyId: PasskeyId }),
    output: Done,
  },
  /**
   * The first one needs an email. A new one in place of the last needs none, signs out every other phone. Only here is
   * the recovery code a proof as well, and it is used up.
   */
  addPassword: {
    method: 'PUT',
    path: '/me/password',
    summary: 'Add an email and a password, or replace the password',
    tag: 'Passkeys',
    statuses: [200],
    access: signedIn,
    input: z.object({
      email: Email.optional(),
      password: Password,
      proof: z.union([...Proof.options, z.strictObject({ recoveryCode: RecoveryCode })]),
    }),
    /** A new one when there was one before, because that no longer works. Shown once. */
    output: z.object({ recoveryCode: z.string().nullable() }),
  },
  /** Takes the place of the last one. */
  newRecoveryCode: {
    method: 'POST',
    path: '/me/recovery-codes',
    summary: 'Get a new recovery code in place of the last one',
    tag: 'Passkeys',
    statuses: [201],
    access: signedIn,
    input: Proven,
    output: z.object({ recoveryCode: z.string() }),
  },
})
