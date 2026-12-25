import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { hashToken, newSecretToken, signedWith } from './secret-token'

export interface KnownPhonesNeeds {
  db: DatabasePort
  linkSecret: string
}

const MOST_FOR_ONE = 10

/**
 * Phones on which somebody came in with their password. Theirs keeps working when strangers have guessed too often
 * elsewhere. It opens nothing by itself. Owns: known_phone.
 */
export function createKnownPhones({ db, linkSecret }: KnownPhonesNeeds) {
  const accountOf = (email: string) => signedWith(linkSecret, `phone/${email.toLowerCase()}`)

  return {
    /** What names it, or null when nobody came into this account on it. */
    async find(phone: string | null, email: string): Promise<string | null> {
      if (phone === null) return null
      const hash = await hashToken(phone)
      const known = await db.query('select 1 from known_phone where phone_hash = $1 and account = $2', [
        hash,
        await accountOf(email),
      ])
      return known.length > 0 ? hash : null
    },

    /** Gives back what the phone keeps: the same as before if we gave it that, so a family can share one. */
    async remember(phone: string | null, personId: PersonId, email: string): Promise<string> {
      const kept = phone !== null && (await isOurs(phone)) ? phone : newSecretToken()
      await db.query(
        `insert into known_phone (phone_hash, person_id, account)
         select $1, id, $3 from person where id = $2 and login_id is not null
         on conflict (phone_hash, person_id) do update set account = excluded.account, last_used_at = now()`,
        [await hashToken(kept), personId, await accountOf(email)],
      )
      await db.query(
        `delete from known_phone where person_id = $1 and phone_hash in (
           select phone_hash from known_phone where person_id = $1 order by last_used_at desc offset $2)`,
        [personId, MOST_FOR_ONE],
      )
      return kept
    },

    /** Every one of theirs, but the one in their hand. */
    async forgetOthers(personId: PersonId, phone: string | null): Promise<void> {
      await db.query('delete from known_phone where person_id = $1 and phone_hash is distinct from $2', [
        personId,
        phone === null ? null : await hashToken(phone),
      ])
    },
  }

  async function isOurs(phone: string): Promise<boolean> {
    const known = await db.query('select 1 from known_phone where phone_hash = $1 limit 1', [await hashToken(phone)])
    return known.length > 0
  }
}

export type KnownPhones = ReturnType<typeof createKnownPhones>
