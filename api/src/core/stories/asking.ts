import type { ChildId, CircleId, GatheringId, Input, Output, PersonId, ThreadId } from '@anvaya/shared'
import { isStillCore } from '../../access/core-member'
import type { Counting } from '../../access/counting'
import { mayHear } from '../../access/hearing'
import { saidNotThem } from '../../access/knowing'
import { lastAsked } from '../../access/reaching'
import { whyNotForChild } from '../../access/own-child'
import { hasBlocked } from '../../access/safe'
import { onceOnly } from '../../access/sent-once'
import type { Sending } from '../../access/sent-once'
import { isStillIn } from '../../access/still-in'
import { stillMay } from '../../access/still-may'
import type { DatabasePort } from '../../integrations/ports'
import type { MediaDoor, Refusal } from '../media'
import type { Describe } from './describing'
import { holdGathering, holdWholeGathering } from './holding'
import { cancelUnused, createLink, createLinkCount, linkMadeWith, mayUseLink } from './links'
import type { LinkCounting, LinkNeeds, NotAsked } from './links'
import { findThread, readThread } from './threads'
import { createTurns } from './turns'
import type { Said, TurnsNeeds } from './turns'

/** How often one person asks further, or somebody else instead, in one gathering in a day. */
export const ASKED_DAILY_MAX = 5

export interface AskingNeeds extends LinkNeeds, LinkCounting, TurnsNeeds {
  db: DatabasePort
  safety: TurnsNeeds['safety']
  counting: Pick<Counting, 'within'>
  media: Pick<MediaDoor, 'recordings' | 'mayMakeLink'>
}

type Asked = Output<'ask'>
interface Question {
  asker: PersonId
  tellerId: PersonId
  circleId: CircleId
  withoutJoining: boolean
  byLink: boolean
  /** Whom they ask it for. Their own, and held by now. */
  childId: ChildId | null | undefined
  /** For a link that can be given once more. */
  sending?: Sending | undefined
}
/** Where a new question belongs. Without a gathering it begins one. */
interface Place {
  gatheringId?: GatheringId | undefined
  startedFrom?: ThreadId | undefined
  insteadOf?: ThreadId
}

/** Questions, and whom they are put to. */
export function createAsking(needs: AskingNeeds, describe: Describe) {
  const { db, webOrigin, media, counting } = needs
  const { addTurn, readSaid, mayUse, looked } = createTurns(needs)
  const countedLink = createLinkCount(needs)

  const countedHere = <T>(asker: PersonId, gatheringId: GatheringId, ask: () => Promise<T>) =>
    counting.within(
      [{ kind: 'asked_further', of: `${asker}/${gatheringId}`, most: ASKED_DAILY_MAX }],
      ask,
      (asked) => typeof asked === 'object' && asked !== null,
    )

  /** Whoever has an account, or has told a story, is asked without a private link. */
  const isByLink = async (tellerId: PersonId, withoutJoining: boolean) =>
    withoutJoining && (await mayUseLink(db, tellerId))

  async function whyNot(tx: DatabasePort, { asker, tellerId, circleId, withoutJoining }: Question) {
    if (await saidNotThem(tx, { circleId, writer: asker, reader: tellerId })) return 'said_not_them'
    if (await hasBlocked(tx, asker, tellerId)) return 'you_blocked_them'
    return withoutJoining && !(await isStillCore(tx, asker, circleId)) ? 'not_found' : null
  }

  const withoutLink = (threadId: ThreadId) => ({ linkUrl: `${webOrigin}/threads/${threadId}`, expiresAt: null })
  const linkTo = async (tx: DatabasePort, threadId: ThreadId, { tellerId, byLink, sending }: Question) =>
    byLink && (await mayUseLink(tx, tellerId))
      ? createLink(tx, needs, threadId, tellerId, await sending?.linkToken(threadId))
      : withoutLink(threadId)

  /** Null when the teller isn't someone else in this circle. */
  async function begin(tx: DatabasePort, question: Question, said: Said, place: Place): Promise<Asked | null> {
    const { asker, tellerId, circleId, childId } = question
    const [thread] = await tx.query<{ id: ThreadId }>(
      `insert into thread (circle_id, asked_by, teller_id, gathering_id, started_from, instead_of, instead_number)
       select circle_id, $2, person_id, coalesce($4::uuid, gen_random_uuid()), $5, $6::uuid,
              case when $6::uuid is not null then
                (select coalesce(max(instead_number), 0) + 1 from thread where instead_of = $6::uuid) end
         from circle_member where circle_id = $1 and person_id = $3 and person_id <> $2 and removed_at is null
       returning id`,
      [circleId, asker, tellerId, place.gatheringId ?? null, place.startedFrom ?? null, place.insteadOf ?? null],
    )
    if (!thread) return null
    await addTurn(tx, { threadId: thread.id, authorId: asker, kind: 'question', childId, ...said })
    return opened(tx, thread.id, question)
  }

  const opened = async (tx: DatabasePort, threadId: ThreadId, question: Question): Promise<Asked> => {
    const link = await linkTo(tx, threadId, question)
    return { thread: await readThread(tx, question.asker, threadId, describe), ...link }
  }

  async function lookedAt<T extends Asked>(asker: PersonId, asked: T): Promise<T> {
    await looked(...asked.thread.turns)
    const seen = await findThread(db, asker, asked.thread.id, describe)
    return { ...asked, thread: seen ?? asked.thread }
  }

  /** Null as for `begin`, and for whoever was asked in the first place. */
  async function passOn(
    tx: DatabasePort,
    question: Question,
    { threadId, gatheringId, tellerId, said, next, insteadOf }: Held,
  ) {
    if (!said || question.tellerId === tellerId) return null
    if (next?.tellerId === question.tellerId) {
      if (!(await isStillIn(tx, question.tellerId, [question.circleId]))) return null
      if (question.byLink) await cancelUnused(tx, next.threadId)
      return { ...(await opened(tx, next.threadId, question)), isNew: false }
    }
    const asked = await begin(tx, question, said, { gatheringId, insteadOf: insteadOf ?? threadId })
    return asked && { ...asked, isNew: true }
  }

  return {
    /**
     * Null when the teller isn't someone else in this circle, or the recording never arrived or is used already.
     * `not_found` when they were just taken out, or let it be answered without joining and aren't a core member. And
     * when they can't ask further there, or hear nothing where it started from.
     */
    async ask(asker: PersonId, input: Input<'ask'>, sending?: Sending): Promise<Asked | Refusal | NotAsked | null> {
      const { circleId, tellerId, question: words, withoutJoining, gatheringId, startedFrom, forChildId } = input
      const said = await readSaid(asker, words)
      if (!said || typeof said === 'string') return said

      const byLink = await isByLink(tellerId, withoutJoining)
      if (byLink && !(await media.mayMakeLink(db, asker))) return 'storage_full'
      const question = { asker, tellerId, circleId, withoutJoining, byLink, childId: forChildId, sending }
      const save = async (tx: DatabasePort) => {
        // Before anything else is held, as wherever something is made for a child.
        const notForChild = await whyNotForChild(tx, asker, { forChildId, circleIds: [circleId] })
        if (notForChild) return notForChild
        if (!(await isStillIn(tx, asker, [circleId]))) return 'not_found'
        if (gatheringId) await holdWholeGathering(tx, gatheringId)
        if (gatheringId && !(await mayAskFurther(tx, asker, circleId, gatheringId))) return 'not_found'
        if (startedFrom && !(await hearsThere(tx, asker, circleId, startedFrom))) return 'not_found'
        const no = await whyNot(tx, question)
        if (no) return no
        if (!(await mayUse(tx, said))) return null
        return begin(tx, question, said, { gatheringId, startedFrom })
      }
      const saved = () => db.transaction(onceOnly(sending, save))
      const counted = () => (byLink ? countedLink(asker, saved) : saved())
      const asked = await (gatheringId ? countedHere(asker, gatheringId, counted) : counted())
      return !asked || typeof asked === 'string' ? asked : lookedAt(asker, asked)
    },

    /** What `ask` gave then, with the same link. Null once their question is gone. */
    async askedBefore(asker: PersonId, threadId: ThreadId, sending: Sending): Promise<Asked | null> {
      const thread = await findThread(db, asker, threadId, describe)
      if (!thread?.turns.some(({ kind }) => kind === 'question')) return null
      const link = await linkMadeWith(db, needs, threadId, await sending.linkToken(threadId))
      return { thread, ...(link ?? withoutLink(threadId)) }
    },

    /** Null as for `ask`. For the same person again it is the same thread, with a new link. */
    async handOver(
      asker: PersonId,
      { threadId, tellerId, withoutJoining }: Input<'handOver'>,
    ): Promise<(Asked & { isNew: boolean }) | NotAsked | 'not_waiting' | 'kept_back' | null> {
      const byLink = await isByLink(tellerId, withoutJoining)
      if (byLink && !(await media.mayMakeLink(db, asker))) return 'storage_full'
      const before = await askedInstead(db, asker, threadId)
      if (!before) return 'not_found'
      if (before.isKeptBack) return 'kept_back'
      const { circleId, childId: forChildId } = before
      const save = async (tx: DatabasePort) => {
        // As when it was asked. Once the profile has gone, it is for nobody in particular.
        const notForChild = await whyNotForChild(tx, asker, { forChildId, circleIds: [circleId] })
        if (notForChild === 'child_not_allowed_here') return notForChild
        const childId = notForChild === null ? forChildId : null
        if (!(await stillMay(tx, asker, 'hand_over', { kind: 'thread', id: threadId }))) return 'not_found'
        const first = await holdQuestion(tx, asker, threadId)
        if (first?.isKeptBack) return 'kept_back'
        if (!first || !mayGoTo(first, tellerId)) return 'not_waiting'
        const question = { asker, tellerId, circleId, withoutJoining, byLink, childId }
        const no = tellerId === first.tellerId ? null : await whyNot(tx, question)
        return no ?? passOn(tx, question, first)
      }
      const saved = () => db.transaction(save)
      const counted = () => (byLink ? countedLink(asker, saved) : saved())
      const asked = await (before.next?.tellerId === tellerId
        ? counted()
        : countedHere(asker, before.gatheringId, counted))
      return !asked || typeof asked === 'string' ? asked : lookedAt(asker, asked)
    },
  }
}

/** Every thread of a gathering has the same asker, and nobody else asks further there. */
const mayAskFurther = async (tx: DatabasePort, asker: PersonId, circleId: CircleId, gatheringId: GatheringId) =>
  (
    await tx.query(
      `select 1 from turn join thread on thread.id = turn.thread_id
        where thread.gathering_id = $3 and thread.circle_id = $2 and thread.asked_by = $1 and ${mayHear('$1')}
        limit 1 for key share of thread`,
      [asker, circleId, gatheringId],
    )
  ).length > 0

const hearsThere = async (tx: DatabasePort, viewer: PersonId, circleId: CircleId, threadId: ThreadId) =>
  (
    await tx.query(
      `select 1 from turn join thread on thread.id = turn.thread_id
        where thread.id = $3 and thread.circle_id = $2 and ${mayHear('$1')} limit 1 for key share of thread`,
      [viewer, circleId, threadId],
    )
  ).length > 0

interface Before {
  circleId: CircleId
  gatheringId: GatheringId
  childId: ChildId | null
  isKeptBack: boolean
  next: Next | null
}

/** As SQL over `thread`. Only whoever asked it sees it then, also once the child is allowed again or the profile has gone. */
const IS_KEPT_BACK = `exists (select 1 from turn where thread_id = thread.id and kind = 'question' and is_kept_back)`

/** Whom else a question was put to, and for which child, before anything is held. */
async function askedInstead(db: DatabasePort, asker: PersonId, threadId: ThreadId) {
  const [thread] = await db.query<Before>(
    `select circle_id as "circleId", gathering_id as "gatheringId", ${lastAsked('$2')} as next,
            (select child_id from turn where thread_id = thread.id and kind = 'question'
              order by created_at limit 1) as "childId", ${IS_KEPT_BACK} as "isKeptBack"
       from thread where id = $1`,
    [threadId, asker],
  )
  return thread
}

/** The last one who was asked instead. Nobody else is, while they can answer or once they did. */
interface Next {
  threadId: ThreadId
  tellerId: PersonId
  isBusy: boolean
}

interface Held {
  threadId: ThreadId
  circleId: CircleId
  gatheringId: GatheringId
  tellerId: PersonId
  /** Null for a side, which nobody was asked for. */
  said: Said | null
  /** As far as whoever asked may know, so nothing says that a story is held. */
  isTold: boolean
  isKeptBack: boolean
  next: Next | null
  /** The very first one that was asked, when that isn't this. */
  insteadOf: ThreadId | null
}

/** Only a question that still waits, and only to one other person at a time. */
const mayGoTo = ({ said, isTold, next }: Held, tellerId: PersonId) =>
  said !== null && (next?.tellerId === tellerId || !(isTold || next?.isBusy))

/** Until the transaction ends, nobody else hands it over. */
async function holdQuestion(tx: DatabasePort, asker: PersonId, threadId: ThreadId): Promise<Held | undefined> {
  await holdGathering(tx, threadId)
  const [held] = await tx.query<Held>(
    `select thread.id as "threadId", circle_id as "circleId", gathering_id as "gatheringId", teller_id as "tellerId",
            instead_of as "insteadOf",
            (select json_build_object('text', text, 'recording', case when audio_path is not null
                      then json_build_object('path', audio_path) end)
               from turn where thread_id = thread.id and kind = 'question' order by created_at limit 1) as said,
            exists (select 1 from turn
                     where turn.thread_id = thread.id and turn.kind = 'story' and ${mayHear('$2')}) as "isTold", ${IS_KEPT_BACK} as "isKeptBack",
            ${lastAsked('$2')} as next
       from thread where id = $1`,
    [threadId, asker],
  )
  return held
}
