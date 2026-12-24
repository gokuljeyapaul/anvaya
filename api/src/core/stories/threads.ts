import type { PersonId, Thread, ThreadId, Turn, TurnId, Understanding } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import type { DatabasePort } from '../../integrations/ports'

export type Describe = (db: DatabasePort, turnId: TurnId) => Promise<Understanding | null>

/** A thread as one person may hear it. Turns they may not hear are left out. */
export async function readThread(
  db: DatabasePort,
  viewer: PersonId,
  threadId: ThreadId,
  describe: Describe,
): Promise<Thread> {
  const [thread] = await db.query<Omit<Thread, 'turns'>>(
    `select id, circle_id as "circleId", asked_by as "askedBy", teller_id as "tellerId" from thread where id = $1`,
    [threadId],
  )
  if (!thread) throw new Error('A thread disappeared while being read')

  const rows = await db.query<Omit<Turn, 'understanding'>>(
    `select turn.id, turn.thread_id as "threadId", turn.author_id as "authorId", turn.kind, turn.text,
            turn.audio_path is not null as "hasAudio", turn.speaker_confirmed_by is not null as "speakerConfirmed",
            to_char(turn.created_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "createdAt"
       from turn join thread on thread.id = turn.thread_id
      where thread.id = $1 and ${mayHear('$2')}
      order by turn.created_at, turn.id`,
    [threadId, viewer],
  )
  const turns: Turn[] = []
  for (const row of rows) turns.push({ ...row, understanding: await describe(db, row.id) })
  return { ...thread, turns }
}
