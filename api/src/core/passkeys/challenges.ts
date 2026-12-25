import type { Change, NewPasskey, PersonId, UsedPasskey } from '@anvaya/shared'
import { hashToken } from '../../access/secret-token'
import type { AskedOfPhone, DatabasePort, PasskeyPort } from '../../integrations/ports'

/** What a fresh proof is for. Leaving a child's view can be asked for only from inside it. */
export type Proving = Change | 'leave_child_view'

/** The one thing an answer is good for, and for whom. */
export type Purpose =
  'account' | 'sign_in' | `join/${string}` | `recover/${string}` | `add/${PersonId}` | `prove/${Proving}/${PersonId}`

/**
 * What phones were asked to sign and haven't answered yet. Only fingerprints are kept, so nobody can read here who has
 * asked for what. Every answer uses its challenge up, whether it is right or not.
 */
export function createChallenges(db: DatabasePort, passkeys: PasskeyPort) {
  const fingerprintOf = (purpose: Purpose) => hashToken(purpose)

  async function remember({ challenge, options }: AskedOfPhone, purpose: Purpose, loginId: string | null) {
    await db.query(
      `insert into passkey_challenge (challenge_hash, good_for, login_id, expires_at)
       values ($1, $2, $3, now() + interval '5 minutes')`,
      [await hashToken(challenge), await fingerprintOf(purpose), loginId],
    )
    return { options }
  }

  /** Null for one we never gave, or gave too long ago, or for something else. */
  async function take(answer: NewPasskey | UsedPasskey, purpose: Purpose) {
    const challenge = passkeys.challengeOf(answer)
    if (challenge === null) return null
    const [asked] = await db.query<{ goodFor: string; loginId: string | null; inTime: boolean }>(
      `delete from passkey_challenge where challenge_hash = $1
       returning good_for as "goodFor", login_id as "loginId", expires_at > now() as "inTime"`,
      [await hashToken(challenge)],
    )
    if (!asked?.inTime || asked.goodFor !== (await fingerprintOf(purpose))) return null
    return { challenge, loginId: asked.loginId }
  }

  return {
    async askForNew(purpose: Purpose, input: { loginId: string; name: string; except?: string[] }) {
      return remember(await passkeys.askForNew({ except: [], ...input }), purpose, input.loginId)
    },

    askForUse: async (purpose: Purpose) => remember(await passkeys.askForUse(), purpose, null),

    /** The new passkey, and the login it is for. One that somebody has already is no good. */
    async readNew(answer: NewPasskey, purpose: Purpose) {
      const asked = await take(answer, purpose)
      if (!asked?.loginId) return null
      const passkey = await passkeys.checkNew(answer, asked.challenge)
      if (!passkey) return null
      const known = await db.query('select 1 from passkey where credential_id = $1', [passkey.credentialId])
      return known.length > 0 ? null : { ...passkey, loginId: asked.loginId }
    },

    /** Whose passkey it was, once they have shown that they hold it. */
    async readUse(answer: UsedPasskey, purpose: Purpose): Promise<Holder | null> {
      const asked = await take(answer, purpose)
      if (!asked) return null
      const [known] = await db.query<Holder & { credentialId: string; publicKey: string }>(
        `select person.id as "personId", person.login_id as "loginId", credential_id as "credentialId",
                public_key as "publicKey"
           from passkey join person on person.id = passkey.person_id
          where credential_id = $1 and person.login_id is not null`,
        [answer.id],
      )
      if (!known || !(await passkeys.checkUse(answer, asked.challenge, known))) return null
      return { personId: known.personId, loginId: known.loginId }
    },
  }
}

export type Challenges = ReturnType<typeof createChallenges>

export interface Holder {
  personId: PersonId
  loginId: string
}
