import type {
  AudioId,
  ChildId,
  CircleId,
  Input,
  Output,
  PersonId,
  Thread,
  ThreadId,
  Turn,
  TurnId,
} from '@anvaya/shared'
import type { LinkCaller } from '../../access/can'
import { isStillCore } from '../../access/core-member'
import { saidNotThem } from '../../access/knowing'
import { holdOwnChild } from '../../access/own-child'
import { isStillIn } from '../../access/still-in'
import { hasBlocked, wasOpened } from '../../access/safe'
import { stillMay } from '../../access/still-may'
import type { DatabasePort, FilesPort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import { setConsent } from '../consent'
import type { MediaDoor, Recording, Refusal } from '../media'
import { forgetWhatAiMadeOf } from '../readings'
import type { Checking } from '../safety'
import type { Trash } from '../trash'
import { deleteTurn } from './deleting'
import type { DeletingNeeds } from './deleting'
import { createDescribing } from './describing'
import { cancelLinks, createLink, createLinkCount, holdTeller, mayUseLink, openLink, tellerOf, useLink } from './links'
import type { LinkCounting, LinkNeeds, NotAsked } from './links'
import { readThreads } from './listing'
import { IS_READY, seeQuestion } from './question'
import { markHeard, newsFor } from './news'
import { confirmSpeaker, findThread, readThread } from './threads'

export interface StoriesNeeds extends LinkNeeds, LinkCounting {
  db: DatabasePort
  files: FilesPort
  jobs: Jobs
  media: Pick<MediaDoor, 'startRecording' | 'recordings' | 'mayMakeLink'>
  /** Starts work on what has just been saved. Nobody waits for it. */
  wake: () => void
  /** Once it was looked at, work on it begins and the other person is told. */
  safety: Pick<Checking, 'mark' | 'settled'>
  trash: Trash
  forgetUnneeded: DeletingNeeds['forgetUnneeded']
  background: (work: Promise<void>) => void
}

/** Questions, answers and replies. Owns: thread, turn, link. */
export function createStories(needs: StoriesNeeds) {
  const { db, files, webOrigin, jobs, media, wake, safety, trash, forgetUnneeded, background } = needs
  const { recordings } = media
  const { describe, readAloudOf } = createDescribing(needs)
  const countedLink = createLinkCount(needs)

  async function addTurn(
    tx: DatabasePort,
    { threadId, authorId, kind, recording, text, childId }: NewTurn,
  ): Promise<TurnId> {
    const [turn] = await tx.query<{ id: TurnId }>(
      'insert into turn (thread_id, author_id, kind, audio_path, text, child_id) values ($1, $2, $3, $4, $5, $6) returning id',
      [threadId, authorId, kind, recording?.path ?? null, text, childId ?? null],
    )
    if (!turn) throw new Error('An insert returned no id')
    await jobs.writeDown(tx, turn.id)
    await safety.mark(tx, { kind: 'turn', id: turn.id })
    return turn.id
  }

  /** Null when the recording never arrived. Refused when it isn't one. */
  async function readSaid(author: PersonId, said: Input<'reply'>['said']): Promise<Said | Refusal | null> {
    if (said.kind === 'text') return { recording: null, text: said.text }
    const recording = await recordings.check(author, said.audioId)
    return recording === null || typeof recording === 'string' ? recording : { recording, text: null }
  }

  /** Their account may just have taken over what they recorded, so nothing is missing before we have looked there too. */
  async function checkAnswer(threadId: ThreadId, audioId: AudioId): Promise<Recording | Refusal | null> {
    const before = await tellerOf(db, threadId)
    const found = before && (await recordings.check(before, audioId))
    if (found !== null) return found
    const now = await tellerOf(db, threadId)
    return now === null || now === before ? null : recordings.check(now, audioId)
  }

  /** One recording belongs to one turn. */
  const mayUse = async (tx: DatabasePort, { recording }: Said) =>
    recording === null || (await recordings.use(tx, recording))

  /** The turn here that this recording already is, if they answered with it. */
  async function sentBefore(
    tx: DatabasePort,
    { threadId, authorId, recording }: Pick<NewTurn, 'threadId' | 'authorId' | 'recording'>,
  ): Promise<TurnId | null> {
    const [turn] = await tx.query<{ id: TurnId }>(
      `select id from turn where thread_id = $1 and author_id = $2 and audio_path = $3 and kind <> 'question'`,
      [threadId, authorId, recording?.path ?? null],
    )
    return turn?.id ?? null
  }

  /** There is more to do than the look. */
  const looked = (...turns: Pick<Turn, 'id'>[]) =>
    safety.settled(...turns.map(({ id }) => ({ kind: 'turn', id }) as const)).then(wake)

  return {
    startUpload: (owner: PersonId, promised: Input<'startUpload'>) =>
      db.transaction((tx) => media.startRecording(tx, { owner }, promised)),
    openLink: (token: string) => openLink(db, needs.linkSecret, token),
    cancelLink: (threadId: ThreadId) => cancelLinks(db, threadId),

    /**
     * Null when the teller isn't someone else in this circle, or the recording never arrived or is used already.
     * `not_found` when they were just taken out, or let it be answered without joining and aren't a core member.
     */
    async ask(
      asker: PersonId,
      { circleId, tellerId, question, withoutJoining, forChildId }: Input<'ask'>,
    ): Promise<Output<'ask'> | Refusal | NotAsked | null> {
      const said = await readSaid(asker, question)
      if (!said || typeof said === 'string') return said

      // Whoever has an account, or has told a story, is asked without one.
      const byLink = withoutJoining && (await mayUseLink(db, tellerId))
      if (byLink && !(await media.mayMakeLink(db, asker))) return 'storage_full'
      const save = async (tx: DatabasePort) => {
        if (!(await holdOwnChild(tx, asker, { forChildId, circleIds: [circleId] }))) return 'not_found'
        if (!(await isStillIn(tx, asker, [circleId]))) return 'not_found'
        if (await saidNotThem(tx, { circleId, writer: asker, reader: tellerId })) return 'said_not_them'
        if (await hasBlocked(tx, asker, tellerId)) return 'you_blocked_them'
        if (withoutJoining && !(await isStillCore(tx, asker, circleId))) return 'not_found'
        if (!(await mayUse(tx, said))) return null
        const [thread] = await tx.query<{ id: ThreadId }>(
          `insert into thread (circle_id, asked_by, teller_id)
           select circle_id, $2, person_id from circle_member
            where circle_id = $1 and person_id = $3 and person_id <> $2 and removed_at is null
           returning id`,
          [circleId, asker, tellerId],
        )
        if (!thread) return null
        await addTurn(tx, { threadId: thread.id, authorId: asker, kind: 'question', childId: forChildId, ...said })
        const link =
          byLink && (await mayUseLink(tx, tellerId))
            ? await createLink(tx, needs, thread.id, tellerId)
            : { linkUrl: `${webOrigin}/threads/${thread.id}`, expiresAt: null }
        return { thread: await readThread(tx, asker, thread.id, describe), ...link }
      }
      const saved = () => db.transaction(save)
      const asked = await (byLink ? countedLink(asker, saved) : saved())
      if (!asked || typeof asked === 'string') return asked
      await looked(...asked.thread.turns)
      const seen = await findThread(db, asker, asked.thread.id, describe)
      return { ...asked, thread: seen ?? asked.thread }
    },

    seeThread: (viewer: PersonId, threadId: ThreadId): Promise<Thread> => readThread(db, viewer, threadId, describe),

    confirmSpeaker: (listener: PersonId, turnId: TurnId) => confirmSpeaker(db, listener, turnId, describe),

    threadsIn: (viewer: PersonId, which: Input<'seeThreads'>) => readThreads(db, viewer, which, readAloudOf),
    newsFor: (viewer: PersonId, paging: Input<'seeNews'>) => newsFor(db, viewer, paging),
    markHeard: (listener: PersonId, heard: Input<'markHeard'>) => markHeard(db, listener, heard),

    /**
     * The teller's first turn in a thread is their story, and everything after it is a reply. Null as for ask, but the
     * same recording sent here again gives the same turn, so a phone that lost the first reply can be sure.
     */
    async reply(
      author: PersonId,
      { threadId, said }: Input<'reply'>,
    ): Promise<
      | { turn: Turn; isNew: boolean }
      | Refusal
      | 'not_found'
      | 'said_not_them'
      | 'you_blocked_them'
      | 'still_working'
      | null
    > {
      const content = await readSaid(author, said)
      if (!content || typeof content === 'string') return content
      const replied = await db.transaction(async (tx) => {
        if (!(await stillMay(tx, author, 'reply', { kind: 'thread', id: threadId }))) return 'not_found'
        const [thread] = await tx.query<{ kind: 'story' | 'reply'; circleId: CircleId; reader: PersonId }>(
          `select circle_id as "circleId", case when asked_by = $2 then teller_id else asked_by end as reader, case when teller_id = $2 and not exists (
                    select 1 from turn where turn.thread_id = thread.id and turn.kind = 'story')
                  then 'story' else 'reply' end as kind
             from thread where id = $1 for update`,
          [threadId, author],
        )
        if (!thread) return null
        if (await saidNotThem(tx, { ...thread, writer: author })) return 'said_not_them'
        if (await hasBlocked(tx, author, thread.reader)) return 'you_blocked_them'
        // Else a reply would show the other that something before it is held.
        const isSentAgain = (await sentBefore(tx, { threadId, authorId: author, ...content })) !== null
        if (!isSentAgain && (await isFirstHeld(tx, threadId, author))) return 'still_working'
        const isNew = await mayUse(tx, content)
        const id = isNew
          ? await addTurn(tx, { threadId, authorId: author, kind: thread.kind, ...content })
          : await sentBefore(tx, { threadId, authorId: author, ...content })
        if (!id) return null
        const { turns } = await readThread(tx, author, threadId, describe)
        const turn = turns.find((added) => added.id === id)
        return turn ? { turn, isNew } : null
      })
      if (!replied || typeof replied === 'string') return replied
      await looked(replied.turn)
      const seen = await findThread(db, author, threadId, describe)
      return { ...replied, turn: seen?.turns.find(({ id }) => id === replied.turn.id) ?? replied.turn }
    },

    async deleteTurn(turnId: TurnId): Promise<void> {
      await db.transaction((tx) => deleteTurn(tx, turnId, { jobs, trash, forgetUnneeded }))
      background(trash.empty())
    },

    /** Null when the turn was only written, never spoken. `still_working` for the moment it takes to clean it. */
    async play(turnId: TurnId): Promise<Output<'play'> | 'still_working' | null> {
      const [turn] = await db.query<{ path: string | null; isReady: boolean }>(
        `select turn.audio_path as path, ${IS_READY} as "isReady" from turn where turn.id = $1`,
        [turnId],
      )
      if (!turn?.path) return null
      return turn.isReady ? files.playLink(turn.path) : 'still_working'
    },

    seeQuestion: ({ threadId }: LinkCaller) => seeQuestion(db, threadId, readAloudOf, files),

    /** Null when they or the question have gone, or whoever asked doesn't run the circle any more. */
    startAnswerUpload({ threadId }: LinkCaller, promised: Input<'startAnswerUpload'>) {
      return db.transaction(async (tx) => {
        const teller = await holdTeller(tx, threadId)
        if (!teller?.isLinkGood) return null
        const { id: owner, hasJoined, askedBy: linkMaker } = teller
        return media.startRecording(tx, hasJoined ? { owner } : { owner, linkMaker }, promised)
      })
    },

    /** Sending the same recording again is `saved`, so a phone that lost the first reply can be sure. */
    async answer({ linkId, threadId }: LinkCaller, { audioId, aiAllowed }: Input<'answer'>): Promise<Answered> {
      const recording = await checkAnswer(threadId, audioId)
      if (recording === null) return 'recording_missing'
      if (typeof recording === 'string') return recording

      const answered = await db.transaction(async (tx) => {
        const teller = await holdTeller(tx, threadId)
        // The thread comes before what is in it, as when a circle closes, so the two can't wait for each other.
        const open = await tx.query('select 1 from thread where id = $1 for key share', [threadId])
        if (!teller || open.length === 0) return 'link_used'
        if (await recordings.use(tx, recording)) {
          if (!teller.isLinkGood || !(await useLink(tx, linkId))) return 'link_used'
          // Since they have joined, only they decide, and no longer a link that somebody else may hold.
          if (!teller.hasJoined) {
            const forget = () => forgetWhatAiMadeOf(tx, trash, teller.id)
            const makeAgain = () => jobs.beginAgain(tx, teller.id)
            const choice = { kind: 'ai_processing', granted: aiAllowed } as const
            await setConsent(tx, teller.id, choice, { forget, makeAgain })
          }
          return { id: await addTurn(tx, { threadId, authorId: teller.id, kind: 'story', recording, text: null }) }
        }
        const same = await sentBefore(tx, { threadId, authorId: teller.id, recording })
        return same ? { id: same } : 'recording_missing'
      })
      if (typeof answered === 'string') return answered
      await looked(answered)
      return 'saved'
    },
  }
}

/** Whether their own question or story here has never been open to the other. */
const isFirstHeld = async (tx: DatabasePort, threadId: ThreadId, author: PersonId) =>
  (
    await tx.query(
      `select 1 from turn where thread_id = $1 and author_id = $2 and kind <> 'reply'
        and not ${wasOpened({ kind: 'turn', id: 'turn.id' })}`,
      [threadId, author],
    )
  ).length > 0

export { forgetStoriesIn, forgetStoriesOf } from './closing'
export type { ClosingNeeds } from './closing'
export { handOverStories } from './deleting'
export { LINKS_DAILY_MAX } from './links'
export type { LinksMax } from './links'

export type Answered = Refusal | 'saved' | 'recording_missing' | 'link_used'

export type Stories = ReturnType<typeof createStories>

interface Said {
  recording: Recording | null
  text: string | null
}

interface NewTurn extends Said {
  threadId: ThreadId
  authorId: PersonId
  kind: Turn['kind']
  childId?: ChildId | undefined
}
