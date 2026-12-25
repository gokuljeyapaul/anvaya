import type { PersonId, UsedPasskey } from '@anvaya/shared'
import { isTooLong } from '@anvaya/shared'
import type { Guessing } from '../../access/guessing'
import type { DatabasePort, SignInPort } from '../../integrations/ports'
import type { Challenges, Proving } from './challenges'
import { findMyself } from './keeping'
import type { Myself } from './keeping'

export interface ProvingNeeds {
  db: DatabasePort
  signIn: Pick<SignInPort, 'prove'>
  guessing: Pick<Guessing, 'ownPassword' | 'leavingChildView'>
}

export type Unproven = 'wrong_credentials' | 'too_many_tries'
/** One of the two. An email would prove nothing, because the whole family knows it. */
export interface AnyProof {
  password?: string | undefined
  passkey?: UsedPasskey | undefined
}

/**
 * A fresh proof of who somebody is, for whatever an open session isn't enough for. Every such thing asks here. Gives back
 * who they were before they proved it, so `holdMyself` sees whether that has changed.
 */
export function createProve({ db, signIn, guessing }: ProvingNeeds, challenges: Challenges) {
  return async (personId: PersonId, what: Proving, proof: AnyProof, address: string): Promise<Myself | Unproven> => {
    const me = await findMyself(db, 'id', personId)
    if (!me) return 'wrong_credentials'
    const { password, passkey } = proof
    if (passkey) {
      // A wrong passkey isn't a guess: nobody can try one after another.
      const holder = await challenges.readUse(passkey, `prove/${what}/${personId}`)
      return holder?.id === personId ? me : 'wrong_credentials'
    }
    if (password === undefined) return 'wrong_credentials'
    const limit = what === 'leave_child_view' ? 'leavingChildView' : 'ownPassword'
    const proved = await guessing[limit](personId, async () =>
      isTooLong(password) ? null : signIn.prove(me.loginId, password, address),
    )
    if (proved === 'too_many_tries') return proved
    return proved === null ? 'wrong_credentials' : me
  }
}

export type Prove = ReturnType<typeof createProve>
