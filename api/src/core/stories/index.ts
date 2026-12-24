import type { AudioId, Input, Language, Output, PersonId, Thread, ThreadId, Turn } from '@anvaya/shared'
import type { LinkCaller } from '../../access/can'
import type { DatabasePort, FilesPort } from '../../integrations/ports'
import { cancelLinks, createLink, openLink, useLink } from './links'
import { findRecording, startUpload } from './recordings'

export interface StoriesNeeds {
  db: DatabasePort
  files: FilesPort
  webOrigin: string
}

/** Questions, answers and replies. Owns: thread, turn, link. */
export function createStories({ db, files, webOrigin }: StoriesNeeds) {
  return {
    startUpload: (owner: PersonId, contentType: string) => startUpload(files, owner, contentType),
    openLink: (token: string) => openLink(db, token),
    cancelLink: (threadId: ThreadId) => cancelLinks(db, threadId),

    /** Null when the teller isn't someone else in this circle, or the recording never arrived. */
    async ask(asker: PersonId, { circleId, tellerId, question }: Input<'ask'>): Promise<Output<'ask'> | null> {
      const audioPath = question.kind === 'audio' ? await findRecording(files, asker, question.audioId) : null
      if (question.kind === 'audio' && audioPath === null) return null
      const text = question.kind === 'text' ? question.text : null

      return db.transaction(async (tx) => {
        const [thread] = await tx.query<{ id: ThreadId }>(
          `insert into thread (circle_id, asked_by, teller_id)
           select circle_id, $2, person_id from circle_member
            where circle_id = $1 and person_id = $3 and person_id <> $2 and removed_at is null
           returning id`,
          [circleId, asker, tellerId],
        )
        if (!thread) return null
        await tx.query(
          `insert into turn (thread_id, author_id, kind, audio_path, text) values ($1, $2, 'question', $3, $4)`,
          [thread.id, asker, audioPath, text],
        )
        const link = await createLink(tx, webOrigin, thread.id, tellerId)
        return { thread: await readThread(tx, thread.id), ...link }
      })
    },

    async seeQuestion({ threadId, personId }: LinkCaller): Promise<Output<'seeQuestion'>> {
      const [question] = await db.query<QuestionRow>(
        `select asker.name as "askedBy", coalesce(called.name, teller.name) as "tellerName", teller.language,
                turn.text as question, turn.audio_path as "audioPath"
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
      const { audioPath, ...rest } = question
      const original = audioPath === null ? null : await files.playLink(audioPath)
      return { ...rest, readAloudUrl: null, originalUrl: original?.url ?? null }
    },

    /** Sending the same recording again is `saved`, so a phone that lost the first reply can be sure. */
    async answer({ linkId, threadId, personId }: LinkCaller, audioId: AudioId): Promise<Answered> {
      const path = await findRecording(files, personId, audioId)
      if (path === null) return 'recording_missing'

      return db.transaction(async (tx) => {
        if (await useLink(tx, linkId)) {
          await tx.query(`insert into turn (thread_id, author_id, kind, audio_path) values ($1, $2, 'story', $3)`, [
            threadId,
            personId,
            path,
          ])
          return 'saved'
        }
        const same = await tx.query('select 1 from turn where thread_id = $1 and author_id = $2 and audio_path = $3', [
          threadId,
          personId,
          path,
        ])
        return same.length > 0 ? 'saved' : 'link_used'
      })
    },
  }
}

export type Answered = 'saved' | 'recording_missing' | 'link_used'

export type Stories = ReturnType<typeof createStories>

interface QuestionRow {
  askedBy: string
  tellerName: string
  language: Language
  question: string | null
  audioPath: string | null
}

async function readThread(db: DatabasePort, threadId: ThreadId): Promise<Thread> {
  const [thread] = await db.query<Omit<Thread, 'turns'>>(
    `select id, circle_id as "circleId", asked_by as "askedBy", teller_id as "tellerId" from thread where id = $1`,
    [threadId],
  )
  if (!thread) throw new Error('A thread disappeared while being read')

  const turns = await db.query<Omit<Turn, 'understanding'>>(
    `select id, thread_id as "threadId", author_id as "authorId", kind, text, audio_path is not null as "hasAudio",
            speaker_confirmed_by is not null as "speakerConfirmed",
            to_char(created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
       from turn where thread_id = $1 order by turn.created_at, id`,
    [threadId],
  )
  return { ...thread, turns: turns.map((turn) => ({ ...turn, understanding: null })) }
}
