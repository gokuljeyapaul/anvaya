import type { Change, NewPasskey, PersonId, UsedPasskey } from '@anvaya/shared'
import { networksOf } from '../../access/network'
import type { Network } from '../../access/network'
import { hashToken, signedWith } from '../../access/secret-token'
import type { AskedOfPhone, DatabasePort, PasskeyPort } from '../../integrations/ports'
import type { Myself } from './keeping'

export interface ChallengesNeeds {
  db: DatabasePort
  passkeys: PasskeyPort
  linkSecret: string
}

/** What a fresh proof is for. Leaving a child's view can be asked for only from inside it. */
export type Proving = Change | 'leave_child_view'

/** The one thing an answer is good for, and for whom. */
export type Purpose =
  | 'account'
  | 'sign_in'
  | `join/${string}`
  | `recover/${string}`
  | `add/${PersonId}/${string}`
  | `prove/${Proving}/${PersonId}`

/** Whoever asks for one. The oldest that nobody answered makes place for a new one, so asking never has to be refused. */
export type Asker = [Network, ...Network[]]
export const someoneAt: (address: string) => Asker = networksOf
export const thisPerson = (personId: PersonId): Asker => [{ name: personId, times: 1 }]
const MOST_UNANSWERED = 300

/**
 * What phones were asked to sign and haven't answered yet. Only fingerprints are kept, so nobody can read here who has
 * asked for what. Every answer uses its challenge up, whether it is right or not.
 */
export function createChallenges({ db, passkeys, linkSecret }: ChallengesNeeds) {
  const fingerprintOf = (purpose: Purpose) => hashToken(purpose)

  const nameOf = (network?: Network) => (network ? signedWith(linkSecret, `asked/${network.name}`) : null)

  async function remember(
    { challenge, options }: AskedOfPhone,
    purpose: Purpose,
    loginId: string | null,
    [home, around]: Asker,
  ) {
    await db.query(REMEMBER, [
      await hashToken(challenge),
      await fingerprintOf(purpose),
      loginId,
      await nameOf(home),
      await nameOf(around),
      home.times * MOST_UNANSWERED - 1,
      (around?.times ?? 1) * MOST_UNANSWERED - 1,
    ])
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
    async askForNew(purpose: Purpose, asker: Asker, input: { loginId: string; name: string; except?: string[] }) {
      return remember(await passkeys.askForNew({ except: [], ...input }), purpose, input.loginId, asker)
    },

    askForUse: async (purpose: Purpose, asker: Asker) => remember(await passkeys.askForUse(), purpose, null, asker),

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
        `select person.id, person.login_id as "loginId", person.ways_in_changed as changed, credential_id as "credentialId",
                public_key as "publicKey"
           from passkey join person on person.id = passkey.person_id
          where credential_id = $1 and person.login_id is not null`,
        [answer.id],
      )
      if (!known || !(await passkeys.checkUse(answer, asked.challenge, known))) return null
      return { id: known.id, loginId: known.loginId, changed: known.changed }
    },
  }
}

export type Challenges = ReturnType<typeof createChallenges>

export type Holder = Pick<Myself, 'id' | 'loginId' | 'changed'>

/** What another request from the same place is just clearing is left to it. */
const oldest = (whose: string, most: string) => `
  delete from passkey_challenge where challenge_hash in (
    select challenge_hash from passkey_challenge where ${whose} order by expires_at desc offset ${most}
       for update skip locked)`

const REMEMBER = `
  with of_home as (${oldest('asked_by = $4', '$6')}), of_range as (${oldest('asked_near = $5', '$7')})
  insert into passkey_challenge (challenge_hash, good_for, login_id, asked_by, asked_near, expires_at)
  values ($1, $2, $3, $4, $5, now() + interval '5 minutes')`
