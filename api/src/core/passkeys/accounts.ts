import type { Input, PersonId } from '@anvaya/shared'
import type { Guessing } from '../../access/guessing'
import type { KnownPhones } from '../../access/known-phones'
import type { NewAccounts } from '../../access/new-accounts'
import type { AskedOfPhone, DatabasePort, SignInPort } from '../../integrations/ports'
import type { Session } from '../../identity'
import type { Invitations } from '../circles'
import { addPerson } from '../safety'
import type { Checking } from '../safety'
import type { Challenges } from './challenges'
import { fingerprintOfCode, giveNewCode } from './codes'
import { findMyself, holdMyself, savePasskey } from './keeping'
import type { Myself } from './keeping'
import type { ThisPhone } from './passwords'

export interface AccountsNeeds {
  db: DatabasePort
  signIn: Pick<SignInPort, 'endSessions' | 'emailOf'>
  guessing: Pick<Guessing, 'recovery' | 'startAgain'>
  phones: Pick<KnownPhones, 'find' | 'forgetOthers'>
  newAccounts: NewAccounts
  invitations: Pick<Invitations, 'look' | 'joinAs'>
  /** Opens a session for a login. Null when nobody uses it any more, or its ways in have changed since. */
  enterAs: (loginId: string, changed: number) => Promise<Session | null>
  safety: Pick<Checking, 'mark' | 'settled'>
  report: (error: unknown) => void
}

export type EnteredWithCode = Session & { recoveryCode: string }
type Wrong = 'wrong_credentials'
type Here = Omit<ThisPhone, 'sessionToken'>
type TooMany = 'too_many_tries'
type NoEntry = 'link_unusable' | 'circle_full'

/** For someone who isn't signed in: a new account, signing in, joining, and coming back with a code. */
export function createAccounts(needs: AccountsNeeds, challenges: Challenges) {
  const { db, signIn, guessing, phones, newAccounts, invitations, enterAs, safety, report } = needs
  // Ours, and not from the service behind the sign-in port, which never hears of them.
  const newLoginId = () => crypto.randomUUID()

  async function enterWithCode(loginId: string, recoveryCode: string, changed = 0): Promise<EnteredWithCode | Wrong> {
    const session = await enterAs(loginId, changed)
    return session ? { ...session, recoveryCode } : 'wrong_credentials'
  }

  async function makeAccount({ passkey, passkeyName, name, language }: Input<'finishPasskeyAccount'>) {
    const made = await challenges.readNew(passkey, 'account')
    if (!made) return 'wrong_credentials'
    const { id, recoveryCode } = await db.transaction(async (tx) => {
      const { id } = await addPerson(tx, safety, { loginId: made.loginId, name, language })
      await savePasskey(tx, { personId: id, passkey: made, name: passkeyName })
      return { id, recoveryCode: await giveNewCode(tx, id) }
    })
    await safety.settled({ kind: 'person', id })
    return { loginId: made.loginId, recoveryCode }
  }

  return {
    async startAccount({ name }: Input<'startPasskeyAccount'>, address: string): Promise<AskedOfPhone | TooMany> {
      if (!(await newAccounts.mayStart(address, 'alone'))) return 'too_many_tries'
      return challenges.askForNew('account', { loginId: newLoginId(), name })
    },

    async finishAccount(
      input: Input<'finishPasskeyAccount'>,
      address: string,
    ): Promise<EnteredWithCode | Wrong | TooMany> {
      const made = await newAccounts.make(address, 'alone', () => makeAccount(input))
      return typeof made === 'string' ? made : enterWithCode(made.loginId, made.recoveryCode)
    },

    startSignIn: (): Promise<AskedOfPhone> => challenges.askForUse('sign_in'),

    async finishSignIn({ passkey }: Input<'finishPasskeySignIn'>): Promise<Session | null> {
      const holder = await challenges.readUse(passkey, 'sign_in')
      return holder && enterAs(holder.loginId, holder.changed)
    },

    async startJoin(token: string, address: string): Promise<AskedOfPhone | NoEntry | TooMany> {
      const invitation = await invitations.look(token)
      if (typeof invitation === 'string') return invitation
      if (!(await newAccounts.mayStart(address, 'invited'))) return 'too_many_tries'
      return challenges.askForNew(`join/${token}`, { loginId: newLoginId(), name: invitation.name })
    },

    async finishJoin(
      token: string,
      { passkeyName: name, passkey }: Input<'finishPasskeyJoin'>,
      address: string,
    ): Promise<EnteredWithCode | NoEntry | Wrong | TooMany> {
      const made = await challenges.readNew(passkey, `join/${token}`)
      if (!made) return 'wrong_credentials'
      let recoveryCode = ''
      const joinWith = {
        loginId: made.loginId,
        alsoSave: async (tx: DatabasePort, personId: PersonId) => {
          await savePasskey(tx, { personId, passkey: made, name })
          recoveryCode = await giveNewCode(tx, personId)
        },
      }
      const person = await newAccounts.make(address, 'invited', () => invitations.joinAs(token, joinWith))
      return typeof person === 'string' ? person : enterWithCode(made.loginId, recoveryCode)
    },

    async startRecovery({ code }: Input<'startRecovery'>, address: string): Promise<AskedOfPhone | Wrong | TooMany> {
      const hash = await fingerprintOfCode(code)
      const owner = await guessing.recovery(address, async () => {
        const [found] = await db.query<{ loginId: string; name: string }>(
          `select login_id as "loginId", name from recovery_code join person on person.id = person_id
            where code_hash = $1 and login_id is not null`,
          [hash],
        )
        return found ?? null
      })
      if (owner === null) return 'wrong_credentials'
      if (owner === 'too_many_tries') return owner
      return challenges.askForNew(`recover/${hash}`, owner)
    },

    /** Every other phone of theirs is signed out, because one of them may be in the wrong hands. */
    async finishRecovery(input: Input<'finishRecovery'>, here: Here): Promise<EnteredWithCode | Wrong> {
      const hash = await fingerprintOfCode(input.code)
      const made = await challenges.readNew(input.passkey, `recover/${hash}`)
      if (!made) return 'wrong_credentials'
      const owner = await findMyself(db, 'login_id', made.loginId)
      if (!owner) return 'wrong_credentials'
      const next = await db.transaction(async (tx) => {
        if (!(await holdMyself(tx, owner))) return null
        const used = await tx.query('delete from recovery_code where person_id = $1 and code_hash = $2 returning 1', [
          owner.id,
          hash,
        ])
        if (used.length === 0) return null
        await savePasskey(tx, { personId: owner.id, passkey: made, name: input.passkeyName })
        return giveNewCode(tx, owner.id)
      })
      if (next === null) return 'wrong_credentials'
      await signIn.endSessions(made.loginId)
      await phones.forgetOthers(owner.id, here.phone)
      await forgetGuesses(owner, here)
      return enterWithCode(made.loginId, next, owner.changed)
    },
  }

  /** Coming back never depends on the service that keeps the emails, and the new code must reach them. */
  async function forgetGuesses({ id, loginId }: Myself, { address, phone }: Here): Promise<void> {
    const email = await signIn.emailOf(loginId).catch((error: unknown) => {
      report(error)
      return null
    })
    await guessing.startAgain(id, email === null ? null : { email, address, phone: await phones.find(phone, email) })
  }
}
