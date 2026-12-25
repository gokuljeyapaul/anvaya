import type { LetterId, PersonId } from '@anvaya/shared'
import { isFine } from '../../access/safe'
import { hasLanded, maySeeLetter } from '../../access/seeing-letters'
import type { DatabasePort } from '../../integrations/ports'
import type { Messages } from '../messages'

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

/** Nothing waits for this: a letter has landed when the clock says so. It is only for telling people. */
export function createLanding({ db, now, noteLanded, messages }: LandingNeeds) {
  /** One that somebody is taking back or stopping right now is left for the next time. */
  function noteSome(): Promise<number> {
    return db.transaction(async (tx) => {
      const landed = await tx.query<{ id: string }>(
        `update letter_delivery set told_at = $1
          where id in (
            select id from letter_delivery
             where ${IS_NEW}
             order by lands_at, id limit $2 for update skip locked)
         returning id`,
        [now().toISOString(), MOST_AT_ONCE],
      )
      for (const { id } of landed) await noteLanded(tx, id)
      return landed.length
    })
  }

  return {
    async noteLandings(): Promise<void> {
      // Every minute asks. So nothing more is asked while nothing has landed.
      const landed = await db.query(`select 1 from letter_delivery where ${IS_NEW} limit 1`, [now().toISOString()])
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
