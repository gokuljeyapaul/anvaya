import type { PersonId, Thread, ThreadId, Turn, TurnId } from '@anvaya/shared'
import { isTalking, isWaiting, mayHear, sideOf } from '../../access/hearing'
import { whileWatched } from '../../access/sight'
import { stillMay } from '../../access/still-may'
import { checkFor } from '../../access/safe'
import { titledAtFor, titleFor } from '../../access/title'
import type { Param } from '../../access/viewer'
import type { DatabasePort } from '../../integrations/ports'
import { forChild, leaveOutNulls } from '../for-child'
import type { Found } from '../for-child'
import { named } from '../named'
import { isoTime } from '../time'
import type { Describe } from './describing'

/** Threads as one person may hear them, in this order. Turns they may not hear are left out, and so is what has just gone. */
export async function findThreads(
  db: DatabasePort,
  viewer: PersonId,
  threadIds: ThreadId[],
  describe: Describe,
): Promise<Thread[]> {
  const threads = await db.query<Titled<Omit<Thread, 'turns' | 'sideOf'>> & { sideOf: ThreadId | null }>(
    `select thread.id, thread.circle_id as "circleId", ${named('asker')} as "askedBy", ${named('teller')} as teller,
            ${sideOf('$2')} as "sideOf",
            ${titleFor('$2')} as title, case when ${isTalking('$2')} then ${isoTime(titledAtFor('$2'))} end as "changedAt",
            case when thread.wanted_title is not null then ${checkFor({ kind: 'thread', id: 'thread.id' }, '$2')} end as check
       from thread join person asker on asker.id = asked_by join person teller on teller.id = teller_id
      where thread.id = any($1::uuid[]) order by array_position($1::uuid[], thread.id)`,
    [threadIds, viewer],
  )

  const rows = await db.query<Found<Omit<Turn, 'understanding' | 'readAloud'>>>(
    `select turn.id, turn.thread_id as "threadId", ${named('author')} as author, turn.kind, turn.text,
            ${forChild('turn', '$2')} as "forChild",
            turn.audio_path is not null as "hasAudio", turn.speaker_confirmed_by is not null as "speakerConfirmed",
            ${isoTime('turn.created_at')} as "createdAt", ${opensAt('$2')} as "opensAt",
            case when turn.is_kept_back and turn.author_id = $2 then true end as "isKeptBack", ${checkFor({ kind: 'turn', id: 'turn.id' }, '$2')} as check
       from turn join thread on thread.id = turn.thread_id join person author on author.id = turn.author_id
      where thread.id = any($1::uuid[]) and ${mayHear('$2')}
      order by turn.created_at, turn.id`,
    [threadIds, viewer],
  )
  const found: Thread[] = []
  for (const { sideOf: near, ...thread } of threads) {
    const turns: Turn[] = []
    const isOneOfThem = [thread.askedBy.personId, thread.teller.personId].includes(viewer)
    for (const row of rows.filter(({ threadId }) => threadId === thread.id)) {
      const isForThem = isOneOfThem && row.author.personId !== viewer
      turns.push({ ...leaveOutNulls(row), ...(await describe(db, row, { id: viewer, isForThem })) })
    }
    found.push({ ...leaveOutTitle(thread), ...(near && { sideOf: near }), turns })
  }
  return found
}

/** Null when it has just gone. */
export async function findThread(
  db: DatabasePort,
  viewer: PersonId,
  threadId: ThreadId,
  describe: Describe,
): Promise<Thread | null> {
  const [thread] = await findThreads(db, viewer, [threadId], describe)
  return thread ?? null
}

/** For whoever asked it, as SQL over `turn`. One that was kept back never opens. */
export const opensAt = (viewer: Param) =>
  `case when turn.author_id = ${viewer} and ${isWaiting('turn')} and not turn.is_kept_back
    then ${isoTime('turn.opens_at')} end`

type About = 'title' | 'changedAt' | 'check'
/** As the database gives it. */
type Titled<Thing extends Pick<Thread, About>> = Omit<Thing, About> & { [Key in About]: Thread[Key] | null }

const leaveOutTitle = <Row extends Titled<Pick<Thread, About>>>({ title, changedAt, check, ...rest }: Row) => ({
  ...rest,
  ...(title !== null && title !== undefined && { title }),
  ...(changedAt && { changedAt }),
  ...(check && { check }),
})

export async function readThread(...which: Parameters<typeof findThread>): Promise<Thread> {
  const thread = await findThread(...which)
  if (!thread) throw new Error('A thread disappeared while being read')
  return thread
}

/** "Yes, that's Appa." From now on the circle can hear it. Null for anything but a story. */
export function confirmSpeaker(
  db: DatabasePort,
  listener: PersonId,
  turnId: TurnId,
  describe: Describe,
): Promise<Turn | 'not_found' | null> {
  return db.transaction(async (tx) => {
    if (!(await stillMay(tx, listener, 'confirm_speaker', { kind: 'turn', id: turnId }))) return 'not_found'
    const [story] = await whileWatched(tx, [{ kind: 'turn', id: turnId }], () =>
      tx.query<{ threadId: ThreadId }>(
        `update turn set speaker_confirmed_by = coalesce(speaker_confirmed_by, $2),
              speaker_confirmed_at = coalesce(speaker_confirmed_at, now())
        where id = $1 and kind = 'story' returning thread_id as "threadId"`,
        [turnId, listener],
      ),
    )
    if (!story) return null
    const { turns } = await readThread(tx, listener, story.threadId, describe)
    return turns.find((turn) => turn.id === turnId) ?? null
  })
}
