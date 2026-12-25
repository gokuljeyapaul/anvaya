import type { Input, Output, Passkey, PersonId, UsedPasskey } from '@anvaya/shared'
import type { Guessing } from '../../access/guessing'
import type { AskedOfPhone, DatabasePort, SignInPort } from '../../integrations/ports'
import { isoTime } from '../time'
import type { Challenges, Proving } from './challenges'
import { giveNewCode } from './codes'
import { holdPerson, savePasskey } from './keeping'

export interface WaysInNeeds {
  db: DatabasePort
  signIn: SignInPort
  guessing: Pick<Guessing, 'ownPassword' | 'leavingChildView'>
}

type Unproven = 'wrong_credentials' | 'too_many_tries'
/** One of the two. An email would prove nothing, because the whole family knows it. */
interface AnyProof {
  password?: string | undefined
  passkey?: UsedPasskey | undefined
}
interface Myself {
  loginId: string
  name: string
}

/** For someone who is signed in, and wants to change how they get in. Each change needs a fresh proof. */
export function createWaysIn({ db, signIn, guessing }: WaysInNeeds, challenges: Challenges) {
  async function myself(personId: PersonId): Promise<Myself | null> {
    const [me] = await db.query<Myself>(
      'select login_id as "loginId", name from person where id = $1 and login_id is not null',
      [personId],
    )
    return me ?? null
  }

  /** A wrong passkey isn't a guess: nobody can try one after another. */
  async function prove(
    personId: PersonId,
    change: Proving,
    { password, passkey }: AnyProof,
  ): Promise<Myself | Unproven> {
    if (passkey) {
      const holder = await challenges.readUse(passkey, `prove/${change}/${personId}`)
      if (holder?.personId !== personId) return 'wrong_credentials'
    } else if (password === undefined) {
      return 'wrong_credentials'
    } else {
      const limit = change === 'leave_child_view' ? 'leavingChildView' : 'ownPassword'
      const proved = await guessing[limit](personId, async () => {
        const me = await myself(personId)
        return me && signIn.prove(me.loginId, password)
      })
      if (proved === null) return 'wrong_credentials'
      if (proved === 'too_many_tries') return proved
    }
    return (await myself(personId)) ?? 'wrong_credentials'
  }

  /** The person is held, so of the last two only one can go. */
  function removeOne(
    personId: PersonId,
    passkeyId: string,
    mayBeLast: boolean,
  ): Promise<'removed' | 'not_found' | 'last_way_in'> {
    return db.transaction(async (tx) => {
      await tx.query('select 1 from person where id = $1 for no key update', [personId])
      const all = await tx.query<{ id: string }>('select id from passkey where person_id = $1', [personId])
      if (!all.some(({ id }) => id === passkeyId)) return 'not_found'
      if (all.length === 1 && !mayBeLast) return 'last_way_in'
      await tx.query('delete from passkey where id = $1', [passkeyId])
      return 'removed'
    })
  }

  return {
    startProof: ({ for: change }: Input<'startProof'>, personId: PersonId) =>
      challenges.askForUse(`prove/${change}/${personId}`),

    async see(personId: PersonId): Promise<Output<'seeWaysIn'>> {
      const passkeys = await db.query<Passkey>(
        `select id, name, ${isoTime('added_at')} as "addedAt" from passkey where person_id = $1
          order by passkey.added_at, id`,
        [personId],
      )
      const codes = await db.query('select 1 from recovery_code where person_id = $1', [personId])
      const me = await myself(personId)
      const hasPassword = me !== null && (await signIn.hasPassword(me.loginId))
      return { passkeys, hasPassword, hasRecoveryCode: codes.length > 0 }
    },

    async startPasskey(
      personId: PersonId,
      { proof }: Input<'startPasskey'>,
    ): Promise<Pick<AskedOfPhone, 'options'> | Unproven> {
      const me = await prove(personId, 'add_passkey', proof)
      if (typeof me === 'string') return me
      const there = await db.query<{ id: string }>(
        'select credential_id as id from passkey where person_id = $1 order by added_at, passkey.id',
        [personId],
      )
      return challenges.askForNew(`add/${personId}`, { ...me, except: there.map(({ id }) => id) })
    },

    async finishPasskey(
      personId: PersonId,
      { passkeyName: name, passkey }: Input<'finishPasskey'>,
    ): Promise<Passkey | Unproven> {
      const made = await challenges.readNew(passkey, `add/${personId}`)
      if (!made) return 'wrong_credentials'
      return db.transaction(async (tx) => {
        if (!(await holdPerson(tx, personId, made.loginId))) return 'wrong_credentials'
        return savePasskey(tx, { personId, passkey: made, name })
      })
    },

    /** Signs out every other phone, because this may be the lost one. A recovery code is not a way in. */
    async removePasskey(
      personId: PersonId,
      { passkeyId, proof }: Input<'removePasskey'>,
      sessionToken: string | null,
    ): Promise<'removed' | 'not_found' | 'last_way_in' | Unproven> {
      const me = await prove(personId, 'remove_passkey', proof)
      if (typeof me === 'string') return me
      let removed = await removeOne(personId, passkeyId, false)
      // Asked only when it matters, and never while the person is held: somebody else has to answer.
      if (removed === 'last_way_in' && (await signIn.hasPassword(me.loginId))) {
        removed = await removeOne(personId, passkeyId, true)
      }
      if (removed === 'removed') await signIn.endSessions(me.loginId, sessionToken ?? undefined)
      return removed
    },

    async addPassword(
      personId: PersonId,
      { email, password, proof }: Input<'addPassword'>,
    ): Promise<'added' | 'invalid_request' | Unproven> {
      const me = await prove(personId, 'add_password', proof)
      if (typeof me === 'string') return me
      if (await signIn.hasPassword(me.loginId)) return 'invalid_request'
      if (!(await signIn.addPassword(me.loginId, { email, password }))) return 'wrong_credentials'
      if (await myself(personId)) return 'added'
      // They closed their account meanwhile, and nothing of theirs may stay.
      await signIn.removeLogin(me.loginId)
      return 'wrong_credentials'
    },

    async newRecoveryCode(
      personId: PersonId,
      { proof }: Input<'newRecoveryCode'>,
    ): Promise<{ recoveryCode: string } | Unproven> {
      const me = await prove(personId, 'new_recovery_code', proof)
      if (typeof me === 'string') return me
      return db.transaction(async (tx) => {
        if (!(await holdPerson(tx, personId, me.loginId))) return 'wrong_credentials'
        return { recoveryCode: await giveNewCode(tx, personId) }
      })
    },

    startLeavingChildView: (guardianId: PersonId) => challenges.askForUse(`prove/leave_child_view/${guardianId}`),

    async proveToLeaveChildView(
      guardianId: PersonId,
      { proof }: Input<'leaveChildView'>,
    ): Promise<'proved' | Unproven> {
      const me = await prove(guardianId, 'leave_child_view', proof)
      return typeof me === 'string' ? me : 'proved'
    },

    /** Before an account is closed. Gives back the email they sign in with, if any. */
    async proveToClose(personId: PersonId, proof: Input<'closeAccount'>): Promise<{ email: string | null } | Unproven> {
      const me = await prove(personId, 'close_account', proof)
      return typeof me === 'string' ? me : { email: await signIn.emailOf(me.loginId) }
    },
  }
}
