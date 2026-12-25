import type { DatabasePort } from '../ports'
import { fingerprint, newToken } from '../tokens'

/** Sessions and links for a new password, kept only as fingerprints. Owns: session, password_reset. */
export function createSessions(db: DatabasePort) {
  return {
    async open(loginId: string) {
      const sessionToken = newToken()
      await db.query('delete from session where expires_at <= now()')
      await db.query('insert into session (token_hash, login_id) values ($1, $2)', [fingerprint(sessionToken), loginId])
      return { loginId, sessionToken }
    },

    async loginFor(sessionToken: string) {
      const [session] = await db.query<{ loginId: string }>(
        'select login_id as "loginId" from session where token_hash = $1 and expires_at > now()',
        [fingerprint(sessionToken)],
      )
      return session ?? null
    },

    async end(sessionToken: string) {
      await db.query('delete from session where token_hash = $1', [fingerprint(sessionToken)])
    },

    /** Every one, or every other one. Links for a new password are ended by themselves. */
    async endThoseOf(loginId: string, but?: string) {
      await db.query('delete from session where login_id = $1 and token_hash is distinct from $2', [
        loginId,
        but === undefined ? null : fingerprint(but),
      ])
    },

    endAll: (loginId: string) => db.transaction((tx) => forget(tx, loginId)),

    async endEverybodys() {
      await db.query('truncate session, password_reset')
    },

    async newReset(loginId: string) {
      const token = newToken()
      await db.query('delete from password_reset where expires_at <= now()')
      await db.query('insert into password_reset (token_hash, login_id) values ($1, $2)', [fingerprint(token), loginId])
      return token
    },

    async endResets(loginId: string, tx = db) {
      // In the same order as below, so neither can wait for the other.
      await tx.query(
        `delete from password_reset where token_hash in (
           select token_hash from password_reset where login_id = $1 order by token_hash for update)`,
        [loginId],
      )
    },

    /** Uses up every link this person has. When `work` fails, all of them still work. False for one that is no good. */
    useReset: (token: string, work: (tx: DatabasePort, loginId: string) => Promise<boolean>) =>
      db.transaction(async (tx) => {
        // All in the same order, so two links used at once wait for each other and the second finds nothing.
        const links = await tx.query<{ tokenHash: string; loginId: string; inTime: boolean }>(
          `select token_hash as "tokenHash", login_id as "loginId", expires_at > now() as "inTime"
             from password_reset
            where login_id = (select login_id from password_reset where token_hash = $1)
            order by token_hash for update`,
          [fingerprint(token)],
        )
        const link = links.find(({ tokenHash }) => tokenHash === fingerprint(token))
        if (!link?.inTime || !(await work(tx, link.loginId))) return false
        // Only now, so nobody can come in with the old password after this.
        await forget(tx, link.loginId)
        return true
      }),
  }
}

async function forget(tx: DatabasePort, loginId: string): Promise<void> {
  await tx.query('delete from session where login_id = $1', [loginId])
  await tx.query('delete from password_reset where login_id = $1', [loginId])
}
