import type { AudioId, CircleId, Input, Output, PersonId, Thread, ThreadId, Turn, TurnId } from '@anvaya/shared'
import { createCan } from '../../access/can'
import type { LinkCaller } from '../../access/can'
import { saidNotThem } from '../../access/knowing'
import { hasBlocked } from '../../access/safe'
import { stillMay } from '../../access/still-may'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import { setConsent } from '../consent'
import type { PlayLink } from '../links'
import type { MediaDoor, Recording, Refusal } from '../media'
import { forgetWhatAiMadeOf } from '../readings'
import type { Checking } from '../safety'
import type { Trash } from '../trash'
import { isFirstHeld } from './held'
import { deleteTurn } from './deleting'
import type { DeletingNeeds } from './deleting'
import { createAsking } from './asking'
import type { AskingNeeds } from './asking'
import { createDescribing } from './describing'
import { createGathering } from './gathering'
import { sideHint } from './hint'
import { cancelLinks, holdTeller, openLink, tellerOf, useLink } from './links'
import { readThreads } from './listing'
import { IS_READY, seeQuestion } from './question'
import { markHeard, newsFor } from './news'
import { createOpenings } from './opening'
import type { OpeningNeeds } from './opening'
import { createSides } from './sides'
import { createRenaming } from './title'
import { confirmSpeaker, findThread, readThread } from './threads'
import { createTurns } from './turns'

export interface StoriesNeeds extends AskingNeeds, OpeningNeeds {
  db: DatabasePort
  playLink: PlayLink
  jobs: Jobs
  media: Pick<MediaDoor, 'startRecording' | 'recordings' | 'mayMakeLink'>
  /** Starts work on what has just been saved. Nobody waits for it. */
  wake: () => void
  /** Once it was looked at, work on it begins and the other person is told. */
  safety: Pick<Checking, 'mark' | 'unmark' | 'settled'>
  trash: Trash
  forgetUnneeded: DeletingNeeds['forgetUnneeded']
  background: (work: Promise<void>) => void
  shareWaitMinutes: number
}

/** Questions, answers and replies. Owns: thread, turn, link. */
export function createStories(needs: StoriesNeeds) {
  const { db, playLink, jobs, media, trash, forgetUnneeded, background } = needs
  const { recordings } = media
  const { describe, readAloudOf } = createDescribing(needs)
  const { addTurn, readSaid, mayUse, sentBefore, looked } = createTurns(needs)

  /** Their account may just have taken over what they recorded, so nothing is missing before we have looked there too. */
  async function checkAnswer(threadId: ThreadId, audioId: AudioId): Promise<Recording | Refusal | null> {
    const before = await tellerOf(db, threadId)
    const found = before && (await recordings.check(before, audioId))
    if (found !== null) return found
    const now = await tellerOf(db, threadId)
    return now === null || now === before ? null : recordings.check(now, audioId)
  }

  return {
    startUpload: (owner: PersonId, promised: Input<'startUpload'>) =>
      db.transaction((tx) => media.startRecording(tx, { owner }, promised)),
    ...createAsking(needs, describe),
    ...createSides(needs, describe),
    ...createGathering(needs, describe),
    sideHint: (writer: PersonId, asked: Input<'seeSideHint'>) => sideHint(needs, writer, asked),
    openLink: (token: string) => openLink(db, needs.linkSecret, token),
    cancelLink: (threadId: ThreadId) => cancelLinks(db, threadId),

    seeThread: (viewer: PersonId, threadId: ThreadId): Promise<Thread> => readThread(db, viewer, threadId, describe),

    confirmSpeaker: (listener: PersonId, turnId: TurnId) => confirmSpeaker(db, listener, turnId, describe),

    ...createOpenings(needs),
    rename: createRenaming(needs, describe),
    threadsIn: (viewer: PersonId, which: Input<'seeThreads'>) => readThreads(db, viewer, which, readAloudOf),
    newsFor: (viewer: PersonId, paging: Input<'seeNews'>) => newsFor(db, viewer, paging),
    markHeard: (listener: PersonId, heard: Input<'markHeard'>) => markHeard(db, listener, heard),

    /**
     * Their first answer to a question is their story, and everything after it is a reply. Null as for ask, but the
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
          `select circle_id as "circleId", case when asked_by = $2 then teller_id else asked_by end as reader, case when teller_id = $2
                    and exists (select 1 from turn where turn.thread_id = thread.id and turn.kind = 'question')
                    and not exists (select 1 from turn where turn.thread_id = thread.id and turn.kind = 'story')
                  then 'story' else 'reply' end as kind
             from thread where id = $1 for update`,
          [threadId, author],
        )
        if (!thread) return null
        const no = await whyNoReply(tx, author, { ...thread, threadId })
        if (no) return no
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

    /** `not_found` for a question that has just opened. */
    async deleteTurn(turnId: TurnId): Promise<'deleted' | 'not_found'> {
      const done = await db.transaction((tx) => deleteTurn(tx, turnId, { jobs, trash, forgetUnneeded }))
      background(trash.empty())
      return done
    },

    /** Null when the turn was only written, never spoken. `still_working` for the moment it takes to clean it. */
    async play(viewer: PersonId, turnId: TurnId): Promise<Output<'play'> | 'still_working' | null> {
      const [turn] = await db.query<{ path: string | null; isReady: boolean }>(
        `select turn.audio_path as path, ${IS_READY} as "isReady" from turn where turn.id = $1`,
        [turnId],
      )
      if (!turn?.path) return null
      return turn.isReady ? playLink(db, viewer, turn.path, { kind: 'turn', id: turnId }) : 'still_working'
    },

    seeQuestion: (caller: LinkCaller) => seeQuestion(db, caller, { readAloudOf, playLink }),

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

/** The thread is held by now. The child it was asked for may have been kept out while we waited for it. */
async function whyNoReply(
  tx: DatabasePort,
  writer: PersonId,
  { threadId, circleId, reader }: { threadId: ThreadId; circleId: CircleId; reader: PersonId },
) {
  const mayStill = await createCan(tx)({ kind: 'member', personId: writer }, 'reply', { kind: 'thread', id: threadId })
  if (!mayStill) return 'not_found'
  if (await saidNotThem(tx, { circleId, writer, reader })) return 'said_not_them'
  return (await hasBlocked(tx, writer, reader)) ? 'you_blocked_them' : null
}

export { readGatherings } from './cards'
export { forgetStoriesIn, forgetStoriesOf, forgetWaitingQuestionsOf } from './closing'
export type { ClosingNeeds } from './closing'
export { handOverStories } from './deleting'
export { keepBackQuestionsFor } from './keeping-back'
export { circlesWithNews } from './news'
export { A_QUESTION_HAS_OPENED } from './opening'
export { LINKS_DAILY_MAX, stopLinksOf } from './links'
export type { LinksMax } from './links'

export type Answered = Refusal | 'saved' | 'recording_missing' | 'link_used'

export type Stories = ReturnType<typeof createStories>
