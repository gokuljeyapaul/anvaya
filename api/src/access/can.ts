import {
  ChildId,
  CircleId,
  LetterDraftId,
  LetterId,
  MediaId,
  MemoryId,
  PostId,
  ReadingId,
  ThreadId,
  TurnId,
  WordId,
} from '@anvaya/shared'
import type { Action, ActionsOn, PersonId, ThingKind } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'
import { isParentOf } from './children-here'
import { isKeptFrom, isTalking, isTheirOwn, isWaiting, mayHear } from './hearing'
import { maySeeLetter } from './seeing-letters'
import { maySeeMedia } from './seeing-media'
import { maySeeMemory } from './seeing-memories'
import { maySeePost } from './seeing-posts'
import { maySeeReading } from './seeing-readings'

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
  /** Whoever this phone is signed in as. The link never acts as them. */
  signedInAs?: PersonId
}

/** A phone in a child's hand. The session is the adult's, but it can do nothing that the adult can. */
export interface ChildCaller {
  kind: 'child'
  childId: ChildId
  guardianId: PersonId
  /** The time is over, or a parent has ended it. Nothing opens any more, and the phone stays locked. */
  isOver: boolean
}

export type Caller = MemberCaller | LinkCaller | ChildCaller | { kind: 'stranger' }

export type Can = <T extends ThingKind>(
  caller: Caller,
  action: ActionsOn[T],
  thing: { kind: T; id: string },
) => Promise<boolean>

/** Some things can be seen only from a certain moment. */
interface Asked {
  db: DatabasePort
  now: Date
}
type Rule = (asked: Asked, personId: PersonId, thingId: string) => Promise<boolean>

/** One rule for every action. Adding an action without a rule does not compile. */
const RULES: Record<Action, Rule> = {
  see_circle: isInCircle,
  ask: isInCircle,
  cancel_link: isAsker,
  hear: isAudible,
  reply: mayAnswer,
  add_side: isAudible,
  leave_gathering: mayAnswer,
  hand_over: isAsker,
  confirm_speaker: mayConfirm,
  keep_word: isAudible,
  let_word_go: isKeepingWord,
  direct_show: mayDirect,
  rename_thread: mayDirect,
  invite: isCore,
  add_member: isCore,
  remove_member: isCore,
  change_member: isCore,
  set_role: isCore,
  set_member_city: isCore,
  correct_member: isCore,
  change_circle: isCore,
  close_circle: isCore,
  delete: hasTold,
  see_media: maySee,
  change_media: isOwner,
  see_post: isShownPost,
  change_post: isAuthor,
  send_letter: isInCircle,
  see_letter: isOpenLetter,
  take_back_letter: isSender,
  see_letter_draft: isDrafting,
  see_memory: isShownMemory,
  change_memory: isKeeper,
  add_child: isCore,
  look_after: isGuardian,
  ask_for_reading: isInCircle,
  see_reading: isShownReading,
  delete_reading: isInReading,
  take_out: isCore,
}

/** The only privacy check. */
export function createCan(db: DatabasePort, now = () => new Date()): Can {
  return async (caller, action, thing) =>
    caller.kind === 'member' && RULES[action]({ db, now: now() }, caller.personId, thing.id)
}

async function isInCircle({ db }: Asked, personId: PersonId, circleId: string): Promise<boolean> {
  if (!CircleId.safeParse(circleId).success) return false
  const rows = await db.query(
    'select 1 from circle_member where circle_id = $1 and person_id = $2 and removed_at is null',
    [circleId, personId],
  )
  return rows.length > 0
}

/** True for a thread or any turn in it. Someone who has left the circle no longer counts. */
async function isAsker({ db }: Asked, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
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

/** The one who asked, unless whoever answered has yet to say that it is really them. */
async function mayConfirm(asked: Asked, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  return (await isAsker(asked, personId, threadOrTurnId)) && (await mayDirect(asked, personId, threadOrTurnId))
}

/** One of the two people talking, for something that they can hear. */
async function mayDirect(asked: Asked, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  return (await mayTakePart(asked, personId, threadOrTurnId)) && (await isAudible(asked, personId, threadOrTurnId))
}

/** For a thread, true when there is anything in it this person may hear. */
async function isAudible({ db }: Asked, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  if (!ThreadId.or(TurnId).safeParse(threadOrTurnId).success) return false
  const rows = await db.query(
    `select 1 from turn join thread on thread.id = turn.thread_id
      where (thread.id = $1 or turn.id = $1) and ${mayHear('$2')} limit 1`,
    [threadOrTurnId, personId],
  )
  return rows.length > 0
}

async function isCore({ db }: Asked, personId: PersonId, circleId: string): Promise<boolean> {
  if (!CircleId.safeParse(circleId).success) return false
  const rows = await db.query(
    `select 1 from circle_member
      where circle_id = $1 and person_id = $2 and role = 'core' and removed_at is null`,
    [circleId, personId],
  )
  return rows.length > 0
}

/** Whoever started a thread may always add to it: they can see it, and would wonder why not. */
async function mayAnswer(asked: Asked, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  return (await isAsker(asked, personId, threadOrTurnId)) || (await mayTakePart(asked, personId, threadOrTurnId))
}

/** One of the two people in a thread: the one who asked, or the one who was asked, once the question is there for them. */
async function mayTakePart({ db }: Asked, personId: PersonId, threadOrTurnId: string): Promise<boolean> {
  if (!ThreadId.or(TurnId).safeParse(threadOrTurnId).success) return false
  const rows = await db.query(
    `select 1 from thread
       join circle_member member on member.circle_id = thread.circle_id and member.person_id = $2
      where (thread.id = $1 or thread.id = (select thread_id from turn where id = $1))
        and ${isTalking('$2')} and member.removed_at is null
        and (thread.asked_by = $2 or not ${isKeptFrom('$2')})`,
    [threadOrTurnId, personId],
  )
  return rows.length > 0
}

async function isOwner({ db }: Asked, personId: PersonId, mediaId: string): Promise<boolean> {
  if (!MediaId.safeParse(mediaId).success) return false
  const rows = await db.query('select 1 from media where id = $1 and owner_id = $2 and deleted_at is null', [
    mediaId,
    personId,
  ])
  return rows.length > 0
}

async function maySee({ db, now }: Asked, personId: PersonId, mediaId: string): Promise<boolean> {
  if (!MediaId.safeParse(mediaId).success) return false
  const rows = await db.query(`select 1 from media where media.id = $1 and ${maySeeMedia('$2', '$3')}`, [
    mediaId,
    personId,
    now.toISOString(),
  ])
  return rows.length > 0
}

async function isShownPost({ db }: Asked, personId: PersonId, postId: string): Promise<boolean> {
  if (!PostId.safeParse(postId).success) return false
  return (
    (await db.query(`select 1 from post where post.id = $1 and ${maySeePost('$2')}`, [postId, personId])).length > 0
  )
}

/** Stays true after leaving every circle it is in. */
async function isAuthor({ db }: Asked, personId: PersonId, postId: string): Promise<boolean> {
  if (!PostId.safeParse(postId).success) return false
  return (await db.query('select 1 from post where id = $1 and author_id = $2', [postId, personId])).length > 0
}

/**
 * Stays true after leaving a circle: a person's own words are always theirs to delete. A question belongs to its answer,
 * so only one that nobody can hear yet can be stopped.
 */
async function hasTold({ db }: Asked, personId: PersonId, turnId: string): Promise<boolean> {
  if (!TurnId.safeParse(turnId).success) return false
  const rows = await db.query(
    `select 1 from turn join thread on thread.id = turn.thread_id
      where turn.id = $1 and turn.author_id = $2 and (turn.kind <> 'question' or ${isWaiting('turn')})
        and (${isTheirOwn('$2')} or ${isTalking('$2')})`,
    [turnId, personId],
  )
  return rows.length > 0
}

async function isOpenLetter({ db, now }: Asked, personId: PersonId, letterId: string): Promise<boolean> {
  if (!LetterId.safeParse(letterId).success) return false
  const rows = await db.query(`select 1 from letter where letter.id = $1 and ${maySeeLetter('$2', '$3')}`, [
    letterId,
    personId,
    now.toISOString(),
  ])
  return rows.length > 0
}

/** Until they remove their own copy. */
async function isSender({ db }: Asked, personId: PersonId, letterId: string): Promise<boolean> {
  if (!LetterId.safeParse(letterId).success) return false
  const sent = 'select 1 from letter where id = $1 and from_id = $2 and removed_at is null'
  return (await db.query(sent, [letterId, personId])).length > 0
}

async function isDrafting({ db }: Asked, personId: PersonId, draftId: string): Promise<boolean> {
  if (!LetterDraftId.safeParse(draftId).success) return false
  return (await db.query('select 1 from letter_draft where id = $1 and writer_id = $2', [draftId, personId])).length > 0
}

async function isShownMemory({ db }: Asked, personId: PersonId, memoryId: string): Promise<boolean> {
  if (!MemoryId.safeParse(memoryId).success) return false
  const rows = await db.query(`select 1 from memory where memory.id = $1 and ${maySeeMemory('$2')}`, [
    memoryId,
    personId,
  ])
  return rows.length > 0
}

/** Stays true after leaving every circle it is shared with. */
async function isKeeper({ db }: Asked, personId: PersonId, memoryId: string): Promise<boolean> {
  if (!MemoryId.safeParse(memoryId).success) return false
  return (await db.query('select 1 from memory where id = $1 and owner_id = $2', [memoryId, personId])).length > 0
}

/** Stays true after leaving the circle: letting go of it shows them nothing. */
async function isKeepingWord({ db }: Asked, personId: PersonId, wordId: string): Promise<boolean> {
  if (!WordId.safeParse(wordId).success) return false
  const rows = await db.query('select 1 from word_keeper where word_id = $1 and person_id = $2', [wordId, personId])
  return rows.length > 0
}

/** One of the parents. Nobody else, not even another core member, may know that the child is there. */
async function isGuardian({ db }: Asked, personId: PersonId, childId: string): Promise<boolean> {
  if (!ChildId.safeParse(childId).success) return false
  return isParentOf(db, personId, childId as ChildId)
}

async function isShownReading({ db }: Asked, personId: PersonId, readingId: string): Promise<boolean> {
  if (!ReadingId.safeParse(readingId).success) return false
  const rows = await db.query(`select 1 from reading where reading.id = $1 and ${maySeeReading('$2')}`, [
    readingId,
    personId,
  ])
  return rows.length > 0
}

/** Whoever asked for it, or whose voice it is in. */
async function isInReading({ db }: Asked, personId: PersonId, readingId: string): Promise<boolean> {
  if (!ReadingId.safeParse(readingId).success) return false
  const rows = await db.query(
    `select 1 from reading where reading.id = $1 and $2 in (asked_by, voice_of) and ${maySeeReading('$2')}`,
    [readingId, personId],
  )
  return rows.length > 0
}
