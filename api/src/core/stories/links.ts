import type { CircleId, ThreadId, PersonId } from '@anvaya/shared'
import type { LinkCaller } from '../../access/can'
import { isUnanswered } from '../../access/children-here'
import type { Counting } from '../../access/counting'
import { isStillCore } from '../../access/core-member'
import { isWaiting } from '../../access/hearing'
import type { NotForChild } from '../../access/own-child'
import { isFine, isLookedAtAgain, wasOpened } from '../../access/safe'
import { hashOfLink, newSecretToken } from '../../access/secret-token'
import { endLinksTo } from '../../access/sight'
import { holdCircles } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'
import type { Checking } from '../safety'
import { isoTime } from '../time'

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000

export interface LinkNeeds {
  webOrigin: string
  linkSecret: string
  safety: Pick<Checking, 'mark'>
}

/** For one person in a day. Each link has room for a recording of its own, whatever others have sent. */
export const LINKS_DAILY_MAX = 10

export interface LinksMax {
  /** How many private links one person can make in a day. */
  linksDailyMax?: number
}
export interface LinkCounting extends LinksMax {
  counting: Pick<Counting, 'within'>
}

/** Only a question that really got a private link is counted. */
export const createLinkCount =
  ({ counting, linksDailyMax: most = LINKS_DAILY_MAX }: LinkCounting) =>
  <T>(maker: PersonId, ask: () => Promise<T>): Promise<T | 'too_many_tries'> =>
    counting.within([{ kind: 'private_link', of: maker, most }], ask, hasPrivateLink)

const hasPrivateLink = (asked: unknown) =>
  typeof asked === 'object' && asked !== null && 'expiresAt' in asked && asked.expiresAt !== null

/** Why a question isn't there after all. */
export type NotAsked = NotForChild | 'said_not_them' | 'you_blocked_them' | 'too_many_tries' | 'storage_full'

/** What it greets with may have changed while no link was open, so then the question is looked at again. */
export async function createLink(
  tx: DatabasePort,
  { webOrigin, linkSecret, safety }: LinkNeeds,
  threadId: ThreadId,
  personId: PersonId,
  token = newSecretToken(),
): Promise<{ linkUrl: string; expiresAt: string }> {
  const questions = await tx.query<{ id: string }>(
    `select id from turn where thread_id = $1 and kind = 'question' order by id`,
    [threadId],
  )
  for (const { id } of questions) await safety.mark(tx, { kind: 'turn', id })
  const expiresAt = new Date(Date.now() + LIFETIME_MS).toISOString()
  await tx.query('insert into link (thread_id, person_id, token_hash, expires_at) values ($1, $2, $3, $4)', [
    threadId,
    personId,
    await hashOfLink(linkSecret, token),
    expiresAt,
  ])
  return { linkUrl: urlOf(webOrigin, token), expiresAt }
}

// After "#", so browsers keep the token out of requests, logs and referrers.
const urlOf = (webOrigin: string, token: string) => `${webOrigin}/answer#${token}`

/** The one that was made with this token, whatever became of it since. */
export async function linkMadeWith(
  db: DatabasePort,
  { webOrigin, linkSecret }: LinkNeeds,
  threadId: ThreadId,
  token: string,
): Promise<{ linkUrl: string; expiresAt: string } | null> {
  const [link] = await db.query<{ expiresAt: string }>(
    `select ${isoTime('expires_at')} as "expiresAt" from link where thread_id = $1 and token_hash = $2`,
    [threadId, await hashOfLink(linkSecret, token)],
  )
  return link ? { linkUrl: urlOf(webOrigin, token), expiresAt: link.expiresAt } : null
}

/** Private links are for a teller's first story only, not for an account that an admin has closed, and one that nobody could hear yet isn't it. After that, or once they join, they sign in. */
const FIRST_STORY_STILL_TO_COME = `(person.login_id is null and person.shut_at is null and not exists (
  select 1 from turn told where told.author_id = person.id and told.kind = 'story'
    and ${wasOpened({ kind: 'turn', id: 'told.id' })}))`

export async function mayUseLink(db: DatabasePort, personId: PersonId): Promise<boolean> {
  const rows = await db.query(`select 1 from person where id = $1 and ${FIRST_STORY_STILL_TO_COME}`, [personId])
  return rows.length > 0
}

const QUESTION = { kind: 'turn', id: 'question.id' } as const

/**
 * Null for a link that is unknown, cancelled or expired, whose question is held or still waits, or whose holder has left
 * the circle or needs to sign in. And while whoever made it doesn't run the circle: nobody else can cancel it, and they may have kept it themselves.
 * A used link still opens whatever became of them, so a phone can check that its story arrived.
 * `still_working` for a good one whose question was open and is just being looked at again: a phone keeps what was
 * recorded, and sends it after that.
 */
export async function openLink(
  db: DatabasePort,
  linkSecret: string,
  token: string,
): Promise<LinkCaller | 'still_working' | null> {
  const [found] = await db.query<Omit<LinkCaller, 'kind'> & { isFine: boolean }>(
    `select link.id as "linkId", link.used_at is not null as used, link.person_id as "personId", link.thread_id as "threadId",
            ${isFine(QUESTION)} as "isFine"
       ${GOOD_LINKS} and link.token_hash = $1 and (${isFine(QUESTION)} or ${isLookedAtAgain(QUESTION)})`,
    [await hashOfLink(linkSecret, token)],
  )
  if (!found) return null
  const { isFine: isOpen, ...link } = found
  return isOpen ? { kind: 'link', ...link } : 'still_working'
}

/** But for whether the question was found fine. */
const GOOD_LINKS = `from link
  join thread on thread.id = link.thread_id
  join turn question on question.thread_id = thread.id and question.kind = 'question'
  join person on person.id = link.person_id
  join person asker on asker.id = thread.asked_by
  join circle_member member on member.circle_id = thread.circle_id and member.person_id = link.person_id
  join circle_member maker on maker.circle_id = thread.circle_id and maker.person_id = thread.asked_by
 where link.expires_at > now() and not ${isWaiting('question')}
   and not ${isUnanswered('question.child_id', 'thread.circle_id')}
   and link.cancelled_at is null and person.shut_at is null and member.removed_at is null
   and (link.used_at is not null
     or (maker.role = 'core' and maker.removed_at is null and asker.shut_at is null and ${FIRST_STORY_STILL_TO_COME}))`

/** The same, for one that was opened a moment ago. */
export const isLinkGood = async (db: DatabasePort, linkId: string): Promise<boolean> =>
  (await db.query(`select 1 ${GOOD_LINKS} and link.id = $1 and ${isFine(QUESTION)}`, [linkId])).length > 0

/** Whoever a link's answer is from right now. */
export async function tellerOf(db: DatabasePort, threadId: ThreadId): Promise<PersonId | null> {
  const [thread] = await db.query<{ id: PersonId }>('select teller_id as id from thread where id = $1', [threadId])
  return thread?.id ?? null
}

/**
 * Whoever a link's answer is from. They may have joined since they opened it, and then everything is their account's.
 * Until the transaction ends they can't join, so whoever is just doing that is waited for. Null when they or the thread
 * have gone.
 */
export async function holdTeller(tx: DatabasePort, threadId: ThreadId, isAgain = false): Promise<Teller | null> {
  const [thread] = await tx.query<{ circleId: CircleId; tellerId: PersonId; askedBy: PersonId }>(
    'select circle_id as "circleId", teller_id as "tellerId", asked_by as "askedBy" from thread where id = $1',
    [threadId],
  )
  if (!thread) return null
  await holdCircles(tx, [thread.circleId])
  const place = await tx.query('select 1 from circle_member where circle_id = $1 and person_id = $2 for share', [
    thread.circleId,
    thread.tellerId,
  ])
  // While we waited, their place went to an account they had already. The thread now says which.
  if (place.length === 0) return isAgain ? null : holdTeller(tx, threadId, true)
  const isLinkGood = (await isStillCore(tx, thread.askedBy, thread.circleId)) && !(await isShut(tx, thread.askedBy))
  const [teller] = await tx.query<Pick<Teller, 'id' | 'hasJoined'>>(
    `select id, login_id is not null as "hasJoined" from person where id = $1 and name is not null and shut_at is null for share`,
    [thread.tellerId],
  )
  return teller ? { ...teller, isLinkGood, askedBy: thread.askedBy } : null
}

const isShut = async (tx: DatabasePort, person: PersonId): Promise<boolean> =>
  (await tx.query('select 1 from person where id = $1 and shut_at is not null', [person])).length > 0

interface Teller {
  id: PersonId
  askedBy: PersonId
  hasJoined: boolean
  /** Whoever asked still runs the circle, so nothing new is refused because of them. */
  isLinkGood: boolean
}

export const cancelLinks = (db: DatabasePort, threadId: ThreadId): Promise<void> =>
  db.transaction((tx) => endLinksOf(tx, threadId))

export async function endLinksOf(tx: DatabasePort, threadId: ThreadId): Promise<void> {
  const holders = await tx.query<{ id: PersonId }>(
    'update link set cancelled_at = now() where thread_id = $1 and cancelled_at is null returning person_id as id',
    [threadId],
  )
  endFor(tx, holders)
}

/** Only the last link to somebody opens. One that brought a story still shows that it arrived. */
export async function cancelUnused(tx: DatabasePort, threadId: ThreadId): Promise<void> {
  const holders = await tx.query<{ id: PersonId }>(
    `update link set cancelled_at = now() where thread_id = $1 and used_at is null and cancelled_at is null
     returning person_id as id`,
    [threadId],
  )
  endFor(tx, holders)
}

/** Whoever made them leaves the circle, or doesn't run it any more. Without a circle: an admin has closed their account. The links open nothing then, though they still count. */
export async function stopLinksOf(tx: DatabasePort, maker: PersonId, circleId?: CircleId): Promise<void> {
  const holders = await tx.query<{ id: PersonId }>(
    `select link.person_id as id from link join thread on thread.id = link.thread_id
      where thread.asked_by = $1 and thread.circle_id = coalesce($2, thread.circle_id) and used_at is null and cancelled_at is null and expires_at > now()`,
    [maker, circleId ?? null],
  )
  endFor(tx, holders)
}

function endFor(tx: DatabasePort, holders: { id: PersonId }[]): void {
  endLinksTo(
    tx,
    holders.map(({ id }) => id),
    'all',
  )
}

/** True for exactly one caller, even when two answers arrive together. Never once it was cancelled. */
export async function useLink(db: DatabasePort, linkId: string): Promise<boolean> {
  const used = await db.query(
    `update link set used_at = now()
      where id = $1 and used_at is null and cancelled_at is null and expires_at > now() returning 1`,
    [linkId],
  )
  return used.length === 1
}
