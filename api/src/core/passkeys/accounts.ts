import type { Input, PersonId } from '@anvaya/shared'
import type { Guessing } from '../../access/guessing'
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
  invitations: Pick<Invitations, 'look' | 'joinAs'>
  /** Opens a session for a login. Null when nobody uses it any more. */
  enterAs: (loginId: string) => Promise<Session | null>
}

type Asked = Pick<AskedOfPhone, 'options'>
export type EnteredWithCode = Session & { recoveryCode: string }
type Wrong = 'wrong_credentials'
type NoEntry = 'link_unusable' | 'circle_full'

/** For someone who isn't signed in: a new account, signing in, joining, and coming back with a code. */
export function createAccounts(needs: AccountsNeeds, challenges: Challenges) {
  const { db, signIn, guessing, invitations, enterAs } = needs
  // Ours, and not from the service behind the sign-in port, which never hears of them.
  const newLoginId = () => crypto.randomUUID()

  async function askAnyone(address: string, ask: () => Promise<Asked>): Promise<Asked | 'too_many_tries'> {
    return (await guessing.mayBeAsked(address)) ? ask() : 'too_many_tries'
  }

  async function enterWithCode(loginId: string, recoveryCode: string): Promise<EnteredWithCode | Wrong> {
    const session = await enterAs(loginId)
    return session ? { ...session, recoveryCode } : 'wrong_credentials'
  }

  return {
    startAccount: ({ name }: Input<'startPasskeyAccount'>, address: string) =>
      askAnyone(address, () => challenges.askForNew('account', { loginId: newLoginId(), name })),

    async finishAccount(input: Input<'finishPasskeyAccount'>, address: string): Promise<EnteredWithCode | Wrong> {
      const made = await challenges.readNew(input.passkey, 'account')
      if (!made) return 'wrong_credentials'
      const recoveryCode = await db.transaction(async (tx) => {
        const [person] = await tx.query<{ id: PersonId }>(
          'insert into person (login_id, name, language) values ($1, $2, $3) returning id',
          [made.loginId, input.name, input.language],
        )
        if (!person) throw new Error('An insert returned no person')
        await savePasskey(tx, { personId: person.id, passkey: made, name: input.passkeyName })
        return giveNewCode(tx, person.id)
      })
      await guessing.cameIn(address)
      return enterWithCode(made.loginId, recoveryCode)
    },

    startSignIn: (address: string) => askAnyone(address, () => challenges.askForUse('sign_in')),

    async finishSignIn({ passkey }: Input<'finishPasskeySignIn'>, address: string): Promise<Session | null> {
      const holder = await challenges.readUse(passkey, 'sign_in')
      if (!holder) return null
      await guessing.cameIn(address)
      return enterAs(holder.loginId)
    },

    async startJoin({ token }: Input<'startPasskeyJoin'>): Promise<Asked | NoEntry> {
      const invitation = await invitations.look(token)
      if (typeof invitation === 'string') return invitation
      return challenges.askForNew(`join/${token}`, { loginId: newLoginId(), name: invitation.name })
    },

    async finishJoin(input: Input<'finishPasskeyJoin'>): Promise<EnteredWithCode | NoEntry | Wrong> {
      const { token, passkeyName: name, passkey } = input
      const made = await challenges.readNew(passkey, `join/${token}`)
      if (!made) return 'wrong_credentials'
      let recoveryCode = ''
      const person = await invitations.joinAs(token, {
        loginId: made.loginId,
        alsoSave: async (tx, personId) => {
          await savePasskey(tx, { personId, passkey: made, name })
          recoveryCode = await giveNewCode(tx, personId)
        },
      })
      return typeof person === 'string' ? person : enterWithCode(made.loginId, recoveryCode)
    },

    async startRecovery({ code }: Input<'startRecovery'>, address: string): Promise<Asked | Wrong | 'too_many_tries'> {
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
