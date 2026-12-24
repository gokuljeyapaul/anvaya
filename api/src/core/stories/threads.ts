import type { Thread, ThreadId, Turn, TurnId, Understanding } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'

export type Describe = (db: DatabasePort, turnId: TurnId) => Promise<Understanding | null>

export async function readThread(db: DatabasePort, threadId: ThreadId, describe: Describe): Promise<Thread> {
  const [thread] = await db.query<Omit<Thread, 'turns'>>(
    `select id, circle_id as "circleId", asked_by as "askedBy", teller_id as "tellerId" from thread where id = $1`,
    [threadId],
  )
  if (!thread) throw new Error('A thread disappeared while being read')

  const rows = await db.query<Omit<Turn, 'understanding'>>(
    `select id, thread_id as "threadId", author_id as "authorId", kind, text, audio_path is not null as "hasAudio",
            speaker_confirmed_by is not null as "speakerConfirmed",
            to_char(created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
       from turn where thread_id = $1 order by turn.created_at, id`,
    [threadId],
  )
  const turns: Turn[] = []
  for (const row of rows) turns.push({ ...row, understanding: await describe(db, row.id) })
  return { ...thread, turns }
}
