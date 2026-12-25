import type { PersonId } from '@anvaya/shared'
import { mustStillBeHere } from '../../access/still-in'
import type { DatabasePort } from '../../integrations/ports'

export const HELPER_DAILY_MAX = 40

export interface ShareNeeds {
  db: DatabasePort
  now: () => Date
  /** How many things one person can say to the helper in a day. */
  helperDailyMax?: number
}

const dayOf = (time: string) => `(${time}::timestamptz at time zone 'Asia/Kolkata')::date`

/** Each person's own part of the day, so that nobody can use up the family's money by talking. Owns: helper_day. */
export function createShare({ db, now, helperDailyMax = HELPER_DAILY_MAX }: ShareNeeds) {
  /** In one statement, so two at the same moment never get the same number. */
  async function count(personId: PersonId, what: 'said' | 'opened'): Promise<number> {
    const [row] = await db.transaction(async (tx) => {
      await mustStillBeHere(tx, personId)
      return tx.query<{ times: number }>(
        `insert into helper_day (person_id, day, ${what}) values ($1, ${dayOf('$2')}, 1)
         on conflict (person_id, day) do update set ${what} = least(helper_day.${what}, $3::int) + 1
         returning ${what} as times`,
        [personId, now().toISOString(), helperDailyMax + 1],
      )
    })
    if (!row) throw new Error('A count returned nothing')
    return row.times
  }

  return {
    /** `just_used_up` only the first time, so saying so aloud is paid for once. */
    async say(personId: PersonId): Promise<'left' | 'just_used_up' | 'used_up'> {
      const times = await count(personId, 'said')
      if (times <= helperDailyMax) return 'left'
      return times === helperDailyMax + 1 ? 'just_used_up' : 'used_up'
    },

    /** Whether the hello is still read aloud. */
    async open(personId: PersonId): Promise<boolean> {
      return (await count(personId, 'opened')) <= helperDailyMax
    },
  }
}

/**
 * Conversations that are over, whether or not anybody ended them, and the counts of past days. This runs every minute,
 * and the database allows only so many statements a day, so it is one.
 */
export async function clearEnded(db: DatabasePort, now: Date): Promise<void> {
  await db.query(
    `with over as (delete from helper_conversation where ends_at <= $1::timestamptz)
     delete from helper_day where day < ${dayOf('$1')}`,
    [now.toISOString()],
  )
}

/** For an account that closes. Taking back a yes to AI doesn't start the day again. */
export async function forgetShareOf(tx: DatabasePort, personId: PersonId): Promise<void> {
  await tx.query('delete from helper_day where person_id = $1', [personId])
}
