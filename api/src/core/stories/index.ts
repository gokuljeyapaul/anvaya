import type { Input, Language, Output, PersonId, Thread, ThreadId, Turn, TurnId } from '@anvaya/shared'
import type { LinkCaller } from '../../access/can'
import type { DatabasePort, FilesPort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import { setConsent } from '../consent'
import { cancelLinks, createLink, openLink, useLink } from './links'
import { findRecording, startUpload } from './recordings'
import { readThread } from './threads'

export interface StoriesNeeds {
  db: DatabasePort
  files: FilesPort
  webOrigin: string
  jobs: Jobs
}

/** Questions, answers and replies. Owns: thread, turn, link. */
export function createStories({ db, files, webOrigin, jobs }: StoriesNeeds) {
  const playUrl = async (path: string | null) => (path === null ? null : (await files.playLink(path)).url)

  async function addTurn(tx: DatabasePort, { threadId, authorId, kind, audioPath, text }: NewTurn): Promise<void> {
    const [turn] = await tx.query<{ id: TurnId }>(
      'insert into turn (thread_id, author_id, kind, audio_path, text) values ($1, $2, $3, $4, $5) returning id',
      [threadId, authorId, kind, audioPath, text],
    )
    if (!turn) throw new Error('An insert returned no id')
    await jobs.begin(tx, turn.id)
  }

  return {
    startUpload: (owner: PersonId, contentType: string) => startUpload(files, owner, contentType),
    openLink: (token: string) => openLink(db, token),
    cancelLink: (threadId: ThreadId) => cancelLinks(db, threadId),

    /** Null when the teller isn't someone else in this circle, or the recording never arrived. */
    async ask(asker: PersonId, { circleId, tellerId, question }: Input<'ask'>): Promise<Output<'ask'> | null> {
      const audioPath = question.kind === 'audio' ? await findRecording(files, asker, question.audioId) : null
      if (question.kind === 'audio' && audioPath === null) return null
      const text = question.kind === 'text' ? question.text : null

      const asked = await db.transaction(async (tx) => {
        const [thread] = await tx.query<{ id: ThreadId }>(
          `insert into thread (circle_id, asked_by, teller_id)
           select circle_id, $2, person_id from circle_member
            where circle_id = $1 and person_id = $3 and person_id <> $2 and removed_at is null
           returning id`,
          [circleId, asker, tellerId],
        )
        if (!thread) return null
        await addTurn(tx, { threadId: thread.id, authorId: asker, kind: 'question', audioPath, text })
        const link = await createLink(tx, webOrigin, thread.id, tellerId)
        return { thread: await readThread(tx, asker, thread.id, jobs.understandingOf), ...link }
      })
      jobs.wake()
      return asked
    },

    seeThread: (viewer: PersonId, threadId: ThreadId): Promise<Thread> =>
      readThread(db, viewer, threadId, jobs.understandingOf),

    /** "Yes, that's Appa." From now on the circle can hear it. Null for anything but a story. */
    async confirmSpeaker(listener: PersonId, turnId: TurnId): Promise<Turn | null> {
      const [story] = await db.query<{ threadId: ThreadId }>(
        `update turn set speaker_confirmed_by = coalesce(speaker_confirmed_by, $2)
          where id = $1 and kind = 'story' returning thread_id as "threadId"`,
        [turnId, listener],
      )
      if (!story) return null
      const { turns } = await readThread(db, listener, story.threadId, jobs.understandingOf)
      return turns.find((turn) => turn.id === turnId) ?? null
    },

    /** Null when the turn was only written, never spoken. */
    async play(turnId: TurnId): Promise<Output<'play'> | null> {
      const [turn] = await db.query<{ path: string | null }>('select audio_path as path from turn where id = $1', [
        turnId,
      ])
      return turn?.path ? files.playLink(turn.path) : null
    },

    async seeQuestion({ threadId, personId }: LinkCaller): Promise<Output<'seeQuestion'>> {
      const [question] = await db.query<QuestionRow>(
        `select asker.name as "askedBy", coalesce(called.name, teller.name) as "tellerName", teller.language,
                turn.id as "turnId", turn.text as question, turn.audio_path as "audioPath"
           from thread
           join turn on turn.thread_id = thread.id and turn.kind = 'question'
           join person asker on asker.id = thread.asked_by
           join person teller on teller.id = $2
           left join call_name called on called.circle_id = thread.circle_id
            and called.caller_id = thread.asked_by and called.person_id = teller.id
          where thread.id = $1
          order by turn.created_at limit 1`,
        [threadId, personId],
      )
      if (!question) throw new Error('A link has no question')
      const { audioPath, turnId, ...rest } = question
      const readAloud = await jobs.readAloudOf(turnId)
      return {
        ...rest,
        question: readAloud?.text ?? rest.question,
        readAloudUrl: await playUrl(readAloud?.path ?? null),
        originalUrl: await playUrl(audioPath),
      }
    },

    /** Sending the same recording again is `saved`, so a phone that lost the first reply can be sure. */
    async answer(
      { linkId, threadId, personId }: LinkCaller,
      { audioId, aiAllowed }: Input<'answer'>,
    ): Promise<Answered> {
      const path = await findRecording(files, personId, audioId)
      if (path === null) return 'recording_missing'

      const answered = await db.transaction(async (tx) => {
        if (await useLink(tx, linkId)) {
          await setConsent(tx, personId, { kind: 'ai_processing', granted: aiAllowed })
          await addTurn(tx, { threadId, authorId: personId, kind: 'story', audioPath: path, text: null })
          return 'saved'
        }
        const same = await tx.query('select 1 from turn where thread_id = $1 and author_id = $2 and audio_path = $3', [
          threadId,
          personId,
          path,
        ])
        return same.length > 0 ? 'saved' : 'link_used'
      })
      jobs.wake()
      return answered
    },
  }
}

export type Answered = 'saved' | 'recording_missing' | 'link_used'

export type Stories = ReturnType<typeof createStories>

interface NewTurn {
  threadId: ThreadId
  authorId: PersonId
  kind: 'question' | 'story'
  audioPath: string | null
  text: string | null
}

interface QuestionRow {
  turnId: TurnId
  askedBy: string
  tellerName: string
  language: Language
  question: string | null
  audioPath: string | null
}
