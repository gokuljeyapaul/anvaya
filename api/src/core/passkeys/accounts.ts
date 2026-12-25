import type { Input, PersonId } from '@anvaya/shared'
import type { Guessing } from '../../access/guessing'
import type { NewAccounts } from '../../access/new-accounts'
import type { AskedOfPhone, DatabasePort, SignInPort } from '../../integrations/ports'
import type { Session } from '../../identity'
import type { Invitations } from '../circles'
import type { Challenges } from './challenges'
import { fingerprintOfCode, giveNewCode } from './codes'
import { holdPerson, savePasskey } from './keeping'

export interface AccountsNeeds {
  db: DatabasePort
  signIn: Pick<SignInPort, 'endSessions'>
  guessing: Pick<Guessing, 'mayBeAsked' | 'cameIn' | 'recovery'>
  newAccounts: NewAccounts
  invitations: Pick<Invitations, 'look' | 'joinAs'>
  /** Opens a session for a login. Null when nobody uses it any more. */
  enterAs: (loginId: string) => Promise<Session | null>
}

type Asked = Pick<AskedOfPhone, 'options'>
export type EnteredWithCode = Session & { recoveryCode: string }
type Wrong = 'wrong_credentials'
type TooMany = 'too_many_tries'
type NoEntry = 'link_unusable' | 'circle_full'

/** For someone who isn't signed in: a new account, signing in, joining, and coming back with a code. */
export function createAccounts(needs: AccountsNeeds, challenges: Challenges) {
  const { db, signIn, guessing, newAccounts, invitations, enterAs } = needs
  // Ours, and not from the service behind the sign-in port, which never hears of them.
  const newLoginId = () => crypto.randomUUID()

  async function askAnyone(address: string, ask: () => Promise<Asked>): Promise<Asked | TooMany> {
    return (await guessing.mayBeAsked(address)) ? ask() : 'too_many_tries'
  }

  async function enterWithCode(loginId: string, recoveryCode: string): Promise<EnteredWithCode | Wrong> {
    const session = await enterAs(loginId)
    return session ? { ...session, recoveryCode } : 'wrong_credentials'
  }

  async function makeAccount({ passkey, passkeyName, name, language }: Input<'finishPasskeyAccount'>) {
    const made = await challenges.readNew(passkey, 'account')
    if (!made) return 'wrong_credentials'
    const recoveryCode = await db.transaction(async (tx) => {
      const [person] = await tx.query<{ id: PersonId }>(
        'insert into person (login_id, name, language) values ($1, $2, $3) returning id',
        [made.loginId, name, language],
      )
      if (!person) throw new Error('An insert returned no person')
      await savePasskey(tx, { personId: person.id, passkey: made, name: passkeyName })
      return giveNewCode(tx, person.id)
    })
    return { loginId: made.loginId, recoveryCode }
  }

  return {
    async startAccount({ name }: Input<'startPasskeyAccount'>, address: string): Promise<Asked | TooMany> {
      if (!(await newAccounts.mayStart(address, 'alone'))) return 'too_many_tries'
      return askAnyone(address, () => challenges.askForNew('account', { loginId: newLoginId(), name }))
    },

    async finishAccount(
      input: Input<'finishPasskeyAccount'>,
      address: string,
    ): Promise<EnteredWithCode | Wrong | TooMany> {
      const made = await newAccounts.make(address, 'alone', () => makeAccount(input))
      if (typeof made === 'string') return made
      await guessing.cameIn(address)
      return enterWithCode(made.loginId, made.recoveryCode)
    },

    startSignIn: (address: string) => askAnyone(address, () => challenges.askForUse('sign_in')),

    async finishSignIn({ passkey }: Input<'finishPasskeySignIn'>, address: string): Promise<Session | null> {
      const holder = await challenges.readUse(passkey, 'sign_in')
      if (!holder) return null
      await guessing.cameIn(address)
      return enterAs(holder.loginId)
    },

    async startJoin(token: string, address: string): Promise<Asked | NoEntry | TooMany> {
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

    async startRecovery({ code }: Input<'startRecovery'>, address: string): Promise<Asked | Wrong | TooMany> {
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
      return owner === 'too_many_tries' ? owner : challenges.askForNew(`recover/${hash}`, owner)
    },

    /** Every other phone of theirs is signed out, because one of them may be in the wrong hands. */
    async finishRecovery(input: Input<'finishRecovery'>): Promise<EnteredWithCode | Wrong> {
      const hash = await fingerprintOfCode(input.code)
      const made = await challenges.readNew(input.passkey, `recover/${hash}`)
      if (!made) return 'wrong_credentials'
      const next = await db.transaction(async (tx) => {
        const [owner] = await tx.query<{ id: PersonId }>('select id from person where login_id = $1', [made.loginId])
        if (!owner || !(await holdPerson(tx, owner.id, made.loginId))) return null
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
      return enterWithCode(made.loginId, next)
    },
  }
}
