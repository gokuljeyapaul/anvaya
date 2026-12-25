import type { Language, Output, ThreadId, TurnId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'

/** Recordings from before there was a list of files have no row in it. */
export const IS_READY = `not exists (select 1 from media where media.path = turn.audio_path and media.status <> 'ready')`

interface QuestionRow {
  turnId: TurnId
  askedBy: string
  tellerName: string
  language: Language
  question: string | null
  audioPath: string | null
}

/** What a private link shows, and says aloud. */
export async function seeQuestion(
  db: DatabasePort,
  threadId: ThreadId,
  readAloudOf: Jobs['readAloudOf'],
  playUrl: (path: string | null) => Promise<string | null>,
): Promise<Output<'seeQuestion'>> {
  const [question] = await db.query<QuestionRow>(
    `select asker.name as "askedBy", coalesce(called.name, teller.name) as "tellerName", teller.language,
            turn.id as "turnId", turn.text as question, case when ${IS_READY} then turn.audio_path end as "audioPath"
       from thread
       join turn on turn.thread_id = thread.id and turn.kind = 'question'
       join person asker on asker.id = thread.asked_by
       join person teller on teller.id = thread.teller_id
       left join call_name called on called.circle_id = thread.circle_id
        and called.caller_id = thread.asked_by and called.person_id = teller.id
      where thread.id = $1
      order by turn.created_at limit 1`,
    [threadId],
  )
  if (!question) throw new Error('A link has no question')
  const { audioPath, turnId, ...rest } = question
  const readAloud = await readAloudOf(db, turnId)
  return {
    ...rest,
    threadId,
    question: readAloud?.text ?? rest.question,
    readAloudUrl: await playUrl(readAloud?.path ?? null),
    originalUrl: await playUrl(audioPath),
  }
}
