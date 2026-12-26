import type { CircleId, PersonId } from '@anvaya/shared'
import { noteWhenItOpens } from '../../access/opened'
import { whileWatched } from '../../access/sight'
import type { DatabasePort } from '../../integrations/ports'
import { isForChild } from './reading'

export interface Shared {
  kind: 'post' | 'memory'
  id: string
}

export interface Wait {
  /** For how long something waits before others see it. */
  shareWaitMinutes: number
  now: () => Date
}

/** As SQL, by the database's own clock. */
export const AFTER_THE_WAIT = (minutes: string) => `now() + ${minutes}::int * interval '1 minute'`

/** When something opens in a circle. Each circle waits by itself. */
export function createWaiting({ shareWaitMinutes, now }: Wait) {
  async function shareWith(tx: DatabasePort, { kind, id }: Shared, circleIds: CircleId[], waits: boolean) {
    await tx.query(
      `insert into ${kind}_circle (${kind}_id, circle_id, shared_at) select $1, unnest($2::uuid[]), ${AFTER_THE_WAIT('$3')}
       on conflict (${kind}_id, circle_id) do nothing`,
      [id, circleIds, waits ? shareWaitMinutes : 0],
    )
    await noteWhenItOpens(tx, { kind, id })
  }

  return {
    shareWith,

    /** For something just made straight into these circles, with all that is in it. Only what is for a child waits. */
    async shareNew(tx: DatabasePort, thing: Shared, circleIds: CircleId[]): Promise<void> {
      if (circleIds.length > 0) await shareWith(tx, thing, circleIds, await isForChild(tx, thing, now()))
    },

    /** After it was changed. Where it waits, the wait begins anew, and what is for a child waits everywhere again. */
    async waitAnew(tx: DatabasePort, thing: Shared): Promise<void> {
      if (shareWaitMinutes === 0) return
      const { kind, id } = thing
      const hasChild = await isForChild(tx, thing, now())
      const changes = await tx.query(
        `select 1 from ${kind}_circle where ${kind}_id = $1 and ($2::boolean or shared_at > now()) limit 1`,
        [id, hasChild],
      )
      if (changes.length === 0) return
      await whileWatched(tx, [thing], () =>
        tx.query(
          `update ${kind}_circle set shared_at = ${AFTER_THE_WAIT('$2')}, told_at = null
            where ${kind}_id = $1 and ($3::boolean or shared_at > now())`,
          [id, shareWaitMinutes, hasChild],
        ),
      )
      await noteWhenItOpens(tx, thing)
    },
  }
}

export type Waiting = ReturnType<typeof createWaiting>

/** When somebody leaves a circle or is taken out. What they shared never opens there, because they couldn't stop it any more. */
export const forgetWaitingOf = (tx: DatabasePort, person: PersonId, circleId: CircleId) =>
  forgetWaiting(tx, circleId, person)

/** When a circle closes. */
export const forgetWaitingIn = (tx: DatabasePort, circleId: CircleId) => forgetWaiting(tx, circleId, null)

async function forgetWaiting(tx: DatabasePort, circleId: CircleId, person: PersonId | null): Promise<void> {
  for (const [kind, author] of [
    ['post', 'author_id'],
    ['memory', 'owner_id'],
  ] as const) {
    const waiting = await tx.query<{ id: string }>(
      `select ${kind}_id as id from ${kind}_circle join ${kind} on ${kind}.id = ${kind}_id
        where ${kind}.${author} = coalesce($1, ${kind}.${author}) and circle_id = $2 and shared_at > now() order by 1`,
      [person, circleId],
    )
    const ids = waiting.map(({ id }) => id)
    // One of them may open before this change ends, so whoever saw it for that moment hears that it has gone.
    await whileWatched(
      tx,
      ids.map((id) => ({ kind, id })),
      () =>
        tx.query(`delete from ${kind}_circle where ${kind}_id = any($1::uuid[]) and circle_id = $2`, [ids, circleId]),
    )
    for (const id of ids) await noteWhenItOpens(tx, { kind, id })
  }
}
