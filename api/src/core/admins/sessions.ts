import type { PersonId } from '@anvaya/shared'
import { hashToken, newSecretToken } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'
import { writeDown } from './records'

export interface SessionsNeeds {
  db: DatabasePort
  /** The accounts that the settings name. Without any, nobody is an admin. */
  admins: readonly string[]
}

/** An admin has a session of their own, for minutes. Being signed in opens nothing here, and this opens nothing there. */
export function createSessions({ db, admins }: SessionsNeeds) {
  return {
    /** The settings name them. They have proved nothing yet. */
    isNamed: (personId: string) => admins.includes(personId),

    /** Asked for each request, so that taking somebody off the list works at once. */
    async who(token: string | null): Promise<PersonId | null> {
      if (token === null || admins.length === 0) return null
      const [session] = await db.query<{ id: PersonId }>(
        `select person.id from admin_session join person on person.id = person_id
          where token_hash = $1 and expires_at > now() and login_id is not null and shut_at is null
            and person.id = any($2::uuid[])`,
        [await hashToken(token), admins],
      )
      return session?.id ?? null
    },

    /** After a fresh proof. The one before ends. */
    async start(admin: PersonId): Promise<string> {
      const token = newSecretToken()
      const hash = await hashToken(token)
      await db.transaction(async (tx) => {
        await tx.query(
          `insert into admin_session (token_hash, person_id) values ($1, $2)
           on conflict (person_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at`,
          [hash, admin],
        )
        await writeDown(tx, admin, 'came_in')
      })
      return token
    },

    async end(admin: PersonId): Promise<void> {
      await db.query('delete from admin_session where person_id = $1', [admin])
    },
  }
}
