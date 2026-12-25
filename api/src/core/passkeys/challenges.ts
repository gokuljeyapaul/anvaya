import type { Change, NewPasskey, PersonId, UsedPasskey } from '@anvaya/shared'
import { hashToken, isSignedWith, newSecretToken, signedWith } from '../../access/secret-token'
import type { DatabasePort, PasskeyPort } from '../../integrations/ports'
import type { Myself } from './keeping'

export interface ChallengesNeeds {
  db: DatabasePort
  passkeys: PasskeyPort
  linkSecret: string
  now: () => Date
}

interface NewFor {
  loginId: string
  name: string
  except?: string[]
}

/** What we made: something random, its end, a login or nothing, and what we signed it with. */
const SHAPE = /^([\da-f]{64}\.(\d+)\.([\w-]*))\.([\da-f]{64})$/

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

const LIFETIME_MS = 5 * 60 * 1000

/**
 * What phones are asked to sign. Each says until when it is good and, for a new passkey, for which login, and our secret
 * signs that together with its purpose. So nothing is kept for those that nobody answers, however many are asked for.
 * One is used up by its first right answer. Wrong ones aren't kept either, because trying again helps nobody without the
 * passkey.
 */
export function createChallenges({ db, passkeys, linkSecret, now }: ChallengesNeeds) {
  const signed = (purpose: Purpose, begins: string) => `challenge/${JSON.stringify([purpose, begins])}`

  async function make(purpose: Purpose, loginId = ''): Promise<string> {
    const begins = [newSecretToken(), now().getTime() + LIFETIME_MS, loginId].join('.')
    return `${begins}.${await signedWith(linkSecret, signed(purpose, begins))}`
  }

  /** Null for one we never gave, or gave too long ago, or for something else. */
  async function read(answer: NewPasskey | UsedPasskey, purpose: Purpose) {
    const challenge = passkeys.challengeOf(answer)
    const [, begins, end, loginId, signature] = SHAPE.exec(challenge ?? '') ?? []
    if (!challenge || !begins || !signature || Number(end) <= now().getTime()) return null
    const isOurs = await isSignedWith(linkSecret, signed(purpose, begins), signature)
    return isOurs ? { challenge, loginId, end: new Date(Number(end)).toISOString() } : null
  }

  /** False when it was answered before. Of two at once, only the first gets through. */
  async function useUp({ challenge, end }: { challenge: string; end: string }): Promise<boolean> {
    const first = await db.query(
      `insert into passkey_challenge (challenge_hash, expires_at) values ($1, $2)
       on conflict do nothing returning 1 as first`,
      [await hashToken(challenge), end],
    )
    return first.length > 0
  }

  return {
    askForNew: async (purpose: Purpose, { loginId, name, except = [] }: NewFor) =>
      passkeys.askForNew({ loginId, name, except, challenge: await make(purpose, loginId) }),

    askForUse: async (purpose: Purpose) => passkeys.askForUse(await make(purpose)),

    /** The new passkey, and the login it is for. One that somebody has already is no good. */
    async readNew(answer: NewPasskey, purpose: Purpose) {
      const asked = await read(answer, purpose)
      if (!asked?.loginId) return null
      const passkey = await passkeys.checkNew(answer, asked.challenge)
      if (!passkey) return null
      const known = await db.query('select 1 from passkey where credential_id = $1', [passkey.credentialId])
      if (known.length > 0 || !(await useUp(asked))) return null
      return { ...passkey, loginId: asked.loginId }
    },

    /** Whose passkey it was, once they have shown that they hold it. */
    async readUse(answer: UsedPasskey, purpose: Purpose): Promise<Holder | null> {
      const asked = await read(answer, purpose)
      if (!asked) return null
      const [known] = await db.query<Holder & { credentialId: string; publicKey: string }>(
        `select person.id, person.login_id as "loginId", person.ways_in_changed as changed, credential_id as "credentialId",
                public_key as "publicKey"
           from passkey join person on person.id = passkey.person_id
          where credential_id = $1 and person.login_id is not null`,
        [answer.id],
      )
      if (!known || !(await passkeys.checkUse(answer, asked.challenge, known)) || !(await useUp(asked))) return null
      return { id: known.id, loginId: known.loginId, changed: known.changed }
    },
  }
}

export type Challenges = ReturnType<typeof createChallenges>

export type Holder = Pick<Myself, 'id' | 'loginId' | 'changed'>
