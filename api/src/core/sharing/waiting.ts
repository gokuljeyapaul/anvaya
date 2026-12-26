import type { CircleId, PersonId } from '@anvaya/shared'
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
      await whileWatched(tx, [thing], () =>
        tx.query(
          `update ${kind}_circle set shared_at = ${AFTER_THE_WAIT('$2')}, told_at = null
            where ${kind}_id = $1 and ($3::boolean or shared_at > now())`,
          [id, shareWaitMinutes, hasChild],
        ),
      )
    },
  }
}

export type Waiting = ReturnType<typeof createWaiting>

/** When somebody leaves a circle or is taken out. What they shared never opens there, because they couldn't stop it any more. */
export async function forgetWaitingOf(tx: DatabasePort, person: PersonId, circleId: CircleId): Promise<void> {
  for (const [kind, author] of [
    ['post', 'author_id'],
    ['memory', 'owner_id'],
  ] as const) {
    await tx.query(
      `delete from ${kind}_circle using ${kind}
        where ${kind}.id = ${kind}_id and ${kind}.${author} = $1 and circle_id = $2 and shared_at > now()`,
      [person, circleId],
    )
  }
}
