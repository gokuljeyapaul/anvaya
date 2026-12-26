import type { LetterId, PersonId } from '@anvaya/shared'
import { isFine } from '../../access/safe'
import { tellNew } from '../../access/sight'
import { whoSees } from '../../access/sight-looking'
import { hasLanded, maySeeLetter } from '../../access/seeing-letters'
import type { DatabasePort } from '../../integrations/ports'
import type { Messages } from '../messages'
import { AFTER_THE_WAIT } from '../sharing'

export interface LandingNeeds {
  db: DatabasePort
  now: () => Date
  /** Part of the same transaction, so each reader is told once or not yet. */
  noteLanded: (tx: DatabasePort, deliveryId: string) => Promise<void>
  messages: Pick<Messages, 'letterLanded'>
}

const MOST_AT_ONCE = 100
/** One that was closed meanwhile isn't there to be told about. */
const IS_NEW = `told_at is null and ${hasLanded('letter_delivery', '$1')}
  and ${isFine({ kind: 'letter', id: 'letter_delivery.letter_id' })}`

/** For the minute's one look. `$1` is now. */
export const A_LETTER_HAS_LANDED = `exists (select 1 from letter_delivery where ${IS_NEW})`

/** Nothing waits for this: a letter has landed when the clock says so. It is only for telling people. */
export function createLanding({ db, now, noteLanded, messages }: LandingNeeds) {
  /** One that somebody is taking back or stopping right now is left for the next time. */
  function noteSome(): Promise<number> {
    return db.transaction(async (tx) => {
      const landed = await tx.query<{ id: string; reader: PersonId; letterId: LetterId }>(
        `update letter_delivery set told_at = $1
          where id in (
            select id from letter_delivery
             where ${IS_NEW}
             order by lands_at, id limit $2 for update skip locked)
         returning id, person_id as reader, letter_id as "letterId"`,
        [now().toISOString(), MOST_AT_ONCE],
      )
      for (const { id } of landed) await noteLanded(tx, id)
      // Not somebody who has blocked its sender: they would learn that a letter came.
      const seen = await whoSees(
        tx,
        landed.map(({ letterId }) => ({ kind: 'letter', id: letterId })),
      )
      const isSeen = (one: { reader: PersonId; letterId: LetterId }) =>
        seen.some(({ id, personId }) => id === one.letterId && personId === one.reader)
      await tellNew(
        tx,
        landed.filter(isSeen).map(({ reader }) => reader),
      )
      return landed.length
    })
  }

  return {
    noteLandings: async (): Promise<void> => {
      // Whatever wakes us asks. So nothing more is asked while nothing has landed.
      const landed = await db.query(`select 1 where ${A_LETTER_HAS_LANDED}`, [now().toISOString()])
      if (landed.length === 0) return
      while ((await noteSome()) === MOST_AT_ONCE);
    },

    /** By email. Someone who has never signed in has no address, and a letter may have gone since. */
    async tell(deliveryId: string): Promise<void> {
      const [delivery] = await db.query<{ letterId: LetterId; personId: PersonId }>(
        'select letter_id as "letterId", person_id as "personId" from letter_delivery where id = $1',
        [deliveryId],
      )
      if (!delivery) return
      const [found] = await db.query<{ loginId: string; from: string }>(
        `select reader.login_id as "loginId", coalesce(called.name, sender.name) as "from"
           from letter
           join person sender on sender.id = letter.from_id
           join person reader on reader.id = $1
           left join call_name called on called.circle_id = letter.circle_id
            and called.caller_id = reader.id and called.person_id = sender.id
          where letter.id = $3 and reader.login_id is not null and ${maySeeLetter('$1', '$2')}`,
        [delivery.personId, now().toISOString(), delivery.letterId],
      )
      if (found) await messages.letterLanded({ ...found, deliveryId, letterId: delivery.letterId })
    },
  }
}

/**
 * Only one that is for a child. Until then nobody but its sender hears of it. One that was to land sooner lands at that moment, so it doesn't arrive
 * with a time at which its reader had nothing.
 */
export async function waitForAChild(tx: DatabasePort, letterId: LetterId, minutes: number): Promise<void> {
  if (minutes === 0) return
  await tx.query(
    `with waiting as (
       update letter set opens_at = ${AFTER_THE_WAIT('$2')} where id = $1 and child_id is not null returning id, opens_at)
     update letter_delivery set lands_at = greatest(lands_at, opens_at), lands_on = greatest(lands_on,
            (opens_at at time zone coalesce((select time_zone from person where id = person_id), 'UTC'))::date)
       from waiting where letter_id = waiting.id`,
    [letterId, minutes],
  )
}
