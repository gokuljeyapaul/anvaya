import type { PersonId, ThreadId, Turn, TurnId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { Recording } from '../media'

export interface Said {
  recording: Recording | null
  text: string | null
}

export interface NewTurn extends Said {
  threadId: ThreadId
  authorId: PersonId
  kind: Turn['kind']
}

/** The turn here that this recording already is, if they answered with it. */
export async function sentBefore(
  tx: DatabasePort,
  { threadId, authorId, recording }: Pick<NewTurn, 'threadId' | 'authorId' | 'recording'>,
): Promise<TurnId | null> {
  const [turn] = await tx.query<{ id: TurnId }>(
    `select id from turn where thread_id = $1 and author_id = $2 and audio_path = $3 and kind <> 'question'`,
    [threadId, authorId, recording?.path ?? null],
  )
  return turn?.id ?? null
}
