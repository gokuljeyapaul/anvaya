import type { ThreadId, PersonId } from '@anvaya/shared'
import type { LinkCaller } from '../../access/can'
import { createSecretToken, hashToken } from '../../access/secret-token'
import type { DatabasePort } from '../../integrations/ports'

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

export async function createLink(
  db: DatabasePort,
  webOrigin: string,
  threadId: ThreadId,
  personId: PersonId,
): Promise<{ linkUrl: string; expiresAt: string }> {
  const { token, hash } = await createSecretToken()
  const expiresAt = new Date(Date.now() + LIFETIME_MS).toISOString()
  await db.query('insert into link (thread_id, person_id, token_hash, expires_at) values ($1, $2, $3, $4)', [
    threadId,
    personId,
    hash,
    expiresAt,
  ])
  // After "#", so browsers keep the token out of requests, logs and referrers.
  return { linkUrl: `${webOrigin}/answer#${token}`, expiresAt }
}

/** Private links are for a teller's first story only. After that, or once they join, they sign in. */
const FIRST_STORY_STILL_TO_COME = `(person.login_id is null and not exists (
  select 1 from turn told where told.author_id = person.id and told.kind = 'story'))`

export async function mayUseLink(db: DatabasePort, personId: PersonId): Promise<boolean> {
  const rows = await db.query(`select 1 from person where id = $1 and ${FIRST_STORY_STILL_TO_COME}`, [personId])
  return rows.length > 0
}

/**
 * Null for a link that is unknown, cancelled or expired, or whose holder has left the circle or needs to sign in.
 * A used link still opens, so a phone can check that its story arrived.
 */
export async function openLink(db: DatabasePort, token: string): Promise<LinkCaller | null> {
  const [link] = await db.query<Omit<LinkCaller, 'kind'>>(
    `select link.id as "linkId", link.used_at is not null as used, link.person_id as "personId", link.thread_id as "threadId"
       from link
       join thread on thread.id = link.thread_id
       join person on person.id = link.person_id
       join circle_member member on member.circle_id = thread.circle_id and member.person_id = link.person_id
      where link.token_hash = $1 and link.expires_at > now()
        and link.cancelled_at is null and member.removed_at is null
        and (link.used_at is not null or ${FIRST_STORY_STILL_TO_COME})`,
    [await hashToken(token)],
  )
  return link ? { kind: 'link', ...link } : null
}

export async function cancelLinks(db: DatabasePort, threadId: ThreadId): Promise<void> {
  await db.query('update link set cancelled_at = now() where thread_id = $1 and cancelled_at is null', [threadId])
}

/** True for exactly one caller, even when two answers arrive together. */
export async function useLink(db: DatabasePort, linkId: string): Promise<boolean> {
  const used = await db.query('update link set used_at = now() where id = $1 and used_at is null returning id', [
    linkId,
  ])
  return used.length === 1
}
