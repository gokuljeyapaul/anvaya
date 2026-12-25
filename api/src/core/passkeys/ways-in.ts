import type { Input, Output, Passkey, PersonId } from '@anvaya/shared'
import { noteChange } from '../../access/way-in-changes'
import type { AskedOfPhone, DatabasePort, SignInPort } from '../../integrations/ports'
import { isoTime } from '../time'
import { thisPerson } from './challenges'
import type { Challenges, Proving } from './challenges'
import { giveNewCode } from './codes'
import { findMyself, holdMyself, savePasskey } from './keeping'
import type { Myself } from './keeping'
import type { createPasswords, ThisPhone } from './passwords'
import type { AnyProof, Prove, Unproven } from './proving'

type Passwords = Pick<ReturnType<typeof createPasswords>, 'set' | 'signOutOthers'>

export interface WaysInNeeds {
  db: DatabasePort
  signIn: SignInPort
}

/** Changes with their ways in, so a phone that was asked before opens nothing after. */
const adding = ({ id, changed }: Myself) => `add/${id}/${String(changed)}` as const

export type { ThisPhone }

/** For someone who is signed in, and wants to change how they get in, or to close something for good. */
export function createWaysIn({ db, signIn }: WaysInNeeds, challenges: Challenges, prove: Prove, passwords: Passwords) {
  /** The person is held, so of the last two only one can go. Whoever has the lost phone may have made the code. */
  function removeOne(
    me: Myself,
    passkeyId: string,
    mayBeLast: boolean,
  ): Promise<'removed' | 'not_found' | 'last_way_in' | 'wrong_credentials'> {
    return db.transaction(async (tx) => {
      if (!(await holdMyself(tx, me))) return 'wrong_credentials'
      const all = await tx.query<{ id: string }>('select id from passkey where person_id = $1', [me.id])
      if (!all.some(({ id }) => id === passkeyId)) return 'not_found'
      if (all.length === 1 && !mayBeLast) return 'last_way_in'
      await tx.query('delete from passkey where id = $1', [passkeyId])
      await tx.query('delete from recovery_code where person_id = $1', [me.id])
      await noteChange(tx, me.id)
      return 'removed'
    })
  }

  async function isProved(personId: PersonId, what: Proving, proof: AnyProof, address: string) {
    const me = await prove(personId, what, proof, address)
    return typeof me === 'string' ? me : 'proved'
  }

  return {
    startProof: ({ for: change }: Input<'startProof'>, personId: PersonId) =>
      challenges.askForUse(`prove/${change}/${personId}`, thisPerson(personId)),

    async see(personId: PersonId): Promise<Output<'seeWaysIn'>> {
      const passkeys = await db.query<Passkey>(
        `select id, name, ${isoTime('added_at')} as "addedAt" from passkey where person_id = $1
          order by passkey.added_at, id`,
        [personId],
      )
      const [code] = await db.query<{ madeAt: string }>(
        `select ${isoTime('made_at')} as "madeAt" from recovery_code where person_id = $1`,
        [personId],
      )
      const me = await findMyself(db, 'id', personId)
      const hasPassword = me !== null && (await signIn.hasPassword(me.loginId))
      return { passkeys, hasPassword, hasRecoveryCode: code !== undefined, recoveryCodeMadeAt: code?.madeAt ?? null }
    },

    async startPasskey(
      personId: PersonId,
      { proof }: Input<'startPasskey'>,
      address: string,
    ): Promise<Pick<AskedOfPhone, 'options'> | Unproven> {
      const me = await prove(personId, 'add_passkey', proof, address)
      if (typeof me === 'string') return me
      const there = await db.query<{ id: string }>(
        'select credential_id as id from passkey where person_id = $1 order by added_at, passkey.id',
        [personId],
      )
      const except = there.map(({ id }) => id)
      return challenges.askForNew(adding(me), thisPerson(personId), { ...me, except })
    },

    async finishPasskey(
      personId: PersonId,
      { passkeyName: name, passkey }: Input<'finishPasskey'>,
    ): Promise<Passkey | Unproven> {
      const me = await findMyself(db, 'id', personId)
      const made = me && (await challenges.readNew(passkey, adding(me)))
      if (!made) return 'wrong_credentials'
      return db.transaction(async (tx) => {
        if (!(await holdMyself(tx, me))) return 'wrong_credentials'
        return savePasskey(tx, { personId, passkey: made, name })
      })
    },

    /** Signs out every other phone, because this may be the lost one. A recovery code is not a way in. */
    async removePasskey(
      personId: PersonId,
      { passkeyId, proof }: Input<'removePasskey'>,
      here: ThisPhone,
    ): Promise<'removed' | 'not_found' | 'last_way_in' | Unproven> {
      const me = await prove(personId, 'remove_passkey', proof, here.address)
      if (typeof me === 'string') return me
      let removed = await removeOne(me, passkeyId, false)
      // Asked only when it matters, and never while the person is held: somebody else has to answer.
      if (removed === 'last_way_in' && (await signIn.hasPassword(me.loginId))) {
        removed = await removeOne(me, passkeyId, true)
      }
      if (removed === 'removed') await passwords.signOutOthers(me, here)
      return removed
    },

    setPassword: (...given: Parameters<Passwords['set']>) => passwords.set(...given),

    /** The one in their hand stays signed in. */
    async signOutOthers(personId: PersonId, here: ThisPhone): Promise<void> {
      const me = await findMyself(db, 'id', personId)
      if (me) await passwords.signOutOthers(me, here)
    },

    async newRecoveryCode(
      personId: PersonId,
      { proof }: Input<'newRecoveryCode'>,
      address: string,
    ): Promise<{ recoveryCode: string } | Unproven> {
      const me = await prove(personId, 'new_recovery_code', proof, address)
      if (typeof me === 'string') return me
      return db.transaction(async (tx) => {
        if (!(await holdMyself(tx, me))) return 'wrong_credentials'
        return { recoveryCode: await giveNewCode(tx, personId) }
      })
    },

    startLeavingChildView: (guardianId: PersonId) =>
      challenges.askForUse(`prove/leave_child_view/${guardianId}`, thisPerson(guardianId)),
    proveToLeaveChildView: (guardianId: PersonId, { proof }: Input<'leaveChildView'>, address: string) =>
      isProved(guardianId, 'leave_child_view', proof, address),

    /** Before an account or a circle is closed for good. */
    proveToClose: (personId: PersonId, what: 'close_account' | 'close_circle', proof: AnyProof, address: string) =>
      isProved(personId, what, proof, address),
  }
}
