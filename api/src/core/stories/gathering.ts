import type { Gathering, GatheringId, PersonId, ThreadId, WaitingFor } from '@anvaya/shared'
import { mayHear } from '../../access/hearing'
import { stillMay } from '../../access/still-may'
import type { DatabasePort } from '../../integrations/ports'
import { named } from '../named'
import type { Describe } from './describing'
import { holdGathering } from './holding'
import { heard, isWaiting, readCards } from './listing'
import { findThreads } from './threads'

/** A question with everything that belongs to it, as far as one person may hear it. */
export function createGathering({ db }: { db: DatabasePort }, describe: Describe) {
  /** Found through any thread in it. In the order they were begun, so nothing changes its place. */
  const threadsAround = (viewer: PersonId, threadId: ThreadId) =>
    db.query<{ id: ThreadId; gatheringId: GatheringId; startedFrom: ThreadId | null }>(
      `select thread.id, thread.gathering_id as "gatheringId", thread.started_from as "startedFrom" from thread
        where thread.gathering_id = (select gathering_id from thread where id = $2) and exists (${heard('true')})
        order by thread.created_at, thread.id`,
      [viewer, threadId],
    )

  const waitingIn = (viewer: PersonId, threadIds: ThreadId[]) =>
    db.query<WaitingFor>(
      `select thread.id as "threadId", ${named('teller')} as teller
         from thread join person teller on teller.id = thread.teller_id
        where thread.id = any($2::uuid[]) and ${isWaiting} order by thread.created_at, thread.id`,
      [viewer, threadIds],
    )

  /** New stories that began in one of these. */
  const begunIn = (threadIds: ThreadId[]) =>
    db.query<{ id: ThreadId }>('select id from thread where started_from = any($1::uuid[])', [threadIds])

  return {
    /** Null when it has just gone. */
    async seeGathering(viewer: PersonId, threadId: ThreadId): Promise<Gathering | null> {
      const around = await threadsAround(viewer, threadId)
      const threadIds = around.map(({ id }) => id)
      const threads = await findThreads(db, viewer, threadIds, describe)
      const [first] = threads
      const id = around[0]?.gatheringId
      if (!first || !id) return null
      const before = around.flatMap(({ startedFrom }) => startedFrom ?? [])
      const [startedFrom] = await readCards(db, viewer, before)
      const begun = await begunIn(threadIds)
      return {
        id,
        circleId: first.circleId,
        threads,
        waitingFor: await waitingIn(viewer, threadIds),
        startedFrom: startedFrom ?? null,
        ledTo: await readCards(
          db,
          viewer,
          begun.map((one) => one.id),
        ),
      }
    },

    /**
     * Takes a side out of its gathering, with whatever was added to it. Nobody hears more or less of it than before.
     * Done already is done. `not_found` for a question, and for whoever hears nothing there.
     */
    leaveGathering: (actor: PersonId, threadId: ThreadId): Promise<'left' | 'not_found'> =>
      db.transaction(async (tx) => {
        const thread = { kind: 'thread', id: threadId } as const
        if (!(await stillMay(tx, actor, 'leave_gathering', thread))) return 'not_found'
        await holdGathering(tx, threadId)
        const [side] = await tx.query<{ sideOf: ThreadId | null }>(
          `select side_of as "sideOf" from thread
            where id = $2 and exists (select 1 from turn where turn.thread_id = thread.id and ${mayHear('$1')})
              and not exists (select 1 from turn where thread_id = thread.id and kind = 'question')`,
          [actor, threadId],
        )
        if (!side) return 'not_found'
        if (side.sideOf === null) return 'left'
        await tx.query(
          `with recursive part as (
             select $1::uuid as id union select thread.id from thread join part on thread.side_of = part.id)
           update thread set gathering_id = $2 where id in (select id from part)`,
          [threadId, crypto.randomUUID()],
        )
        await tx.query('update thread set started_from = side_of, side_of = null where id = $1', [threadId])
        return 'left'
      }),
  }
}
