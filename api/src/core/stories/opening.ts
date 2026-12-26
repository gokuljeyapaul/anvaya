import type { ThreadId, TurnId } from '@anvaya/shared'
import { isFine } from '../../access/safe'
import { peopleWhoSee, tellNew } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'

export interface OpeningNeeds {
  db: DatabasePort
  /** Part of the same transaction, so whoever was asked is told once or not yet. */
  noteLeft: (tx: DatabasePort, turnId: TurnId) => Promise<void>
}

const MOST_AT_ONCE = 100
const HAS_OPENED = `turn.opens_at <= now() and ${isFine({ kind: 'turn', id: 'turn.id' })}`
/** For the minute's one look. */
export const A_QUESTION_HAS_OPENED = `exists (select 1 from turn where ${HAS_OPENED})`

/**
 * Nothing waits for this: a question for a child is there when the clock says so. It is only for telling people, and so
 * that it arrives when it opened, and not when it was asked.
 */
export function createOpenings({ db, noteLeft }: OpeningNeeds) {
  /** One that somebody is changing right now is left for the next time. */
  const noteSome = (): Promise<number> =>
    db.transaction(async (tx) => {
      const opened = await tx.query<{ id: TurnId; threadId: ThreadId }>(
        `select turn.id, thread.id as "threadId" from turn join thread on thread.id = turn.thread_id
          where ${HAS_OPENED} order by turn.id limit $1 for update of thread, turn skip locked`,
        [MOST_AT_ONCE],
      )
      await tx.query(
        `with opened as (
           update turn set created_at = greatest(created_at, opens_at), opens_at = null where id = any($1::uuid[])
           returning thread_id, created_at)
         update thread set created_at = greatest(thread.created_at, opened.created_at) from opened where id = thread_id`,
        [opened.map(({ id }) => id)],
      )
      for (const { id } of opened) await noteLeft(tx, id)
      if (opened.length > 0) {
        await tellNew(
          tx,
          await peopleWhoSee(
            tx,
            opened.map(({ id }) => ({ kind: 'turn', id })),
          ),
        )
      }
      return opened.length
    })

  return {
    noteOpenings: async (): Promise<void> => {
      // Whatever wakes us asks. So nothing more is asked while nothing has opened.
      if ((await db.query(`select 1 where ${A_QUESTION_HAS_OPENED}`)).length === 0) return
      while ((await noteSome()) === MOST_AT_ONCE);
    },
  }
}
