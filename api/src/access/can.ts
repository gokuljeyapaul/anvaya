import { CircleId, MediaId, PostId, ThreadId, TurnId } from '@anvaya/shared'
import type { Action, PersonId, ThingKind } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { mayHear } from './hearing'
import { maySeePost } from './seeing-posts'

export interface MemberCaller {
  kind: 'member'
  personId: PersonId
}

/** Holds a private question link. This is not a sign-in. */
export interface LinkCaller {
  kind: 'link'
  linkId: string
  personId: PersonId
  threadId: ThreadId
  /** A story has already arrived through this link. */
  used: boolean
}

export type Caller = MemberCaller | LinkCaller | { kind: 'stranger' }

export interface Thing {
  kind: ThingKind
  id: string
}

export type Can = (caller: Caller, action: Action, thing: Thing) => Promise<boolean>

type Rule = (db: DatabasePort, personId: PersonId, thingId: string) => Promise<boolean>

/** One rule for every action. Adding an action without a rule does not compile. */
const RULES: Record<Action, Rule> = {
  see_circle: isInCircle,
  ask: isInCircle,
  cancel_link: isAsker,
  hear: isAudible,
  reply: isTalking,
  confirm_speaker: isAsker,
  keep_word: isAudible,
  direct_show: isTalking,
  invite: isCore,
  remove_member: isCore,
  set_role: isCore,
  close_circle: isCore,
  delete: hasTold,
  see_media: maySee,
  change_media: isOwner,
  see_post: isShownPost,
  change_post: isAuthor,
}

/** The only privacy check. */
export function createCan(db: DatabasePort): Can {
  return async (caller, action, thing) => caller.kind === 'member' && RULES[action](db, caller.personId, thing.id)
}

async function isInCircle(db: DatabasePort, personId: PersonId, circleId: string): Promise<boolean> {
  if (!CircleId.safeParse(circleId).success) return false
  const rows = await db.query(
    'select 1 from circle_member where circle_id = $1 and person_id = $2 and removed_at is null',
    [circleId, personId],
  )
  return rows.length > 0
}

/** True for a thread or any turn in it. Someone who has left the circle no longer counts. */
async function isAsker(db: DatabasePort, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  if (!ThreadId.or(TurnId).safeParse(threadOrTurnId).success) return false
  const rows = await db.query(
    `select 1 from thread
       join circle_member member on member.circle_id = thread.circle_id and member.person_id = thread.asked_by
      where (thread.id = $1 or thread.id = (select thread_id from turn where id = $1))
        and thread.asked_by = $2 and member.removed_at is null`,
    [threadOrTurnId, personId],
  )
  return rows.length > 0
}

/** For a thread, true when there is anything in it this person may hear. */
async function isAudible(db: DatabasePort, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  if (!ThreadId.or(TurnId).safeParse(threadOrTurnId).success) return false
  const rows = await db.query(
    `select 1 from turn join thread on thread.id = turn.thread_id
      where (thread.id = $1 or turn.id = $1) and ${mayHear('$2')} limit 1`,
    [threadOrTurnId, personId],
  )
  return rows.length > 0
}

async function isCore(db: DatabasePort, personId: PersonId, circleId: string): Promise<boolean> {
  if (!CircleId.safeParse(circleId).success) return false
  const rows = await db.query(
    `select 1 from circle_member
      where circle_id = $1 and person_id = $2 and role = 'core' and removed_at is null`,
    [circleId, personId],
  )
  return rows.length > 0
}

/** One of the two people in a thread: the one who asked, or the one who was asked. */
async function isTalking(db: DatabasePort, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  if (!ThreadId.or(TurnId).safeParse(threadOrTurnId).success) return false
  const rows = await db.query(
    `select 1 from thread
       join circle_member member on member.circle_id = thread.circle_id and member.person_id = $2
      where (thread.id = $1 or thread.id = (select thread_id from turn where id = $1))
        and $2 in (thread.asked_by, thread.teller_id) and member.removed_at is null`,
    [threadOrTurnId, personId],
  )
  return rows.length > 0
}

async function isOwner(db: DatabasePort, personId: PersonId, mediaId: string): Promise<boolean> {
  if (!MediaId.safeParse(mediaId).success) return false
  const rows = await db.query('select 1 from media where id = $1 and owner_id = $2 and deleted_at is null', [
    mediaId,
    personId,
  ])
  return rows.length > 0
}

/** Whoever can see the thing a file belongs to: a post, or a profile, which everyone in the same circle sees. */
async function maySee(db: DatabasePort, personId: PersonId, mediaId: string): Promise<boolean> {
  if (await isOwner(db, personId, mediaId)) return true
  if (!MediaId.safeParse(mediaId).success) return false
  const rows = await db.query(
    `select 1 from post join post_media on post_media.post_id = post.id
      where post_media.media_id = $1 and ${maySeePost('$2')}
     union all
     select 1 from person owner
       join media on media.id = owner.picture_id and media.deleted_at is null
       join circle_member theirs on theirs.person_id = owner.id and theirs.removed_at is null
       join circle_member mine on mine.circle_id = theirs.circle_id and mine.removed_at is null
      where owner.picture_id = $1 and mine.person_id = $2 limit 1`,
    [mediaId, personId],
  )
  return rows.length > 0
}

async function isShownPost(db: DatabasePort, personId: PersonId, postId: string): Promise<boolean> {
  if (!PostId.safeParse(postId).success) return false
  return (
    (await db.query(`select 1 from post where post.id = $1 and ${maySeePost('$2')}`, [postId, personId])).length > 0
  )
}

/** Stays true after leaving every circle it is in. */
async function isAuthor(db: DatabasePort, personId: PersonId, postId: string): Promise<boolean> {
  if (!PostId.safeParse(postId).success) return false
  return (await db.query('select 1 from post where id = $1 and author_id = $2', [postId, personId])).length > 0
}

/** Stays true after leaving a circle: a person's own words are always theirs to delete. */
async function hasTold(db: DatabasePort, personId: PersonId, turnId: string): Promise<boolean> {
  if (!TurnId.safeParse(turnId).success) return false
  const rows = await db.query(`select 1 from turn where id = $1 and author_id = $2 and kind <> 'question'`, [
    turnId,
    personId,
  ])
  return rows.length > 0
}
