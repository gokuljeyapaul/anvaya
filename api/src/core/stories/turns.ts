import type { ChildId, Input, PersonId, ThreadId, Turn, TurnId } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import type { Jobs } from '../../jobs'
import type { MediaDoor, Recording, Refusal } from '../media'
import type { Checking } from '../safety'
import { AFTER_THE_WAIT } from '../sharing'

export interface TurnsNeeds {
  /** Before a question for a child is there. */
  shareWaitMinutes: number
  jobs: Pick<Jobs, 'writeDown'>
  media: Pick<MediaDoor, 'recordings'>
  /** Starts work on what has just been saved. Nobody waits for it. */
  wake: () => void
  /** Once it was looked at, work on it begins and the other person is told. */
  safety: Pick<Checking, 'mark' | 'settled'>
}

export interface Said {
  recording: Pick<Recording, 'path'> | null
  text: string | null
}
export interface Read extends Said {
  recording: Recording | null
}

interface NewTurn extends Said {
  threadId: ThreadId
  authorId: PersonId
  kind: Turn['kind']
  /** Only for a question. */
  childId?: ChildId | null | undefined
  /** Signed in and nobody else, so the circle hears it as soon as it is found fine. */
  isConfirmed?: boolean
}

/** How something said comes into a thread, whoever says it. */
export function createTurns({ jobs, media: { recordings }, wake, safety, shareWaitMinutes }: TurnsNeeds) {
  async function addTurn(
    tx: DatabasePort,
    { threadId, authorId, kind, recording, text, childId, isConfirmed = false }: NewTurn,
  ): Promise<TurnId> {
    const [turn] = await tx.query<{ id: TurnId }>(
      `insert into turn (thread_id, author_id, kind, audio_path, text, child_id, speaker_confirmed_by, speaker_confirmed_at, opens_at)
       select $1, $2::uuid, $3, $4, $5, $6::uuid, case when $7 then $2::uuid end, case when $7 then now() end,
              case when $6::uuid is not null and $8::int > 0 then ${AFTER_THE_WAIT('$8')} end returning id`,
      [threadId, authorId, kind, recording?.path ?? null, text, childId ?? null, isConfirmed, shareWaitMinutes],
    )
    if (!turn) throw new Error('An insert returned no id')
    await jobs.writeDown(tx, turn.id)
    await safety.mark(tx, { kind: 'turn', id: turn.id })
    return turn.id
  }

  /** Null when the recording never arrived. Refused when it isn't one. */
  async function readSaid(author: PersonId, said: Input<'reply'>['said']): Promise<Read | Refusal | null> {
    if (said.kind === 'text') return { recording: null, text: said.text }
    const recording = await recordings.check(author, said.audioId)
    return recording === null || typeof recording === 'string' ? recording : { recording, text: null }
  }

  /** One recording belongs to one turn. */
  const mayUse = async (tx: DatabasePort, { recording }: Read) =>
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

  return { addTurn, readSaid, mayUse, sentBefore, looked }
}
export type Turns = ReturnType<typeof createTurns>
