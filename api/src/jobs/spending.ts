import type { DatabasePort } from '../integrations/ports'

export class DailyLimitReached extends Error {}

export interface Spending {
  /** Sets money aside before a paid call. Throws DailyLimitReached when there isn't enough left today. */
  reserve: (paise: number) => Promise<void>
  /** Returns what a call turned out not to need. */
  giveBack: (paise: number) => Promise<void>
}

const TODAY = `(now() at time zone 'Asia/Kolkata')::date`

export function createSpending(db: DatabasePort, dailyLimitPaise: number): Spending {
  return {
    async reserve(paise) {
      // One statement, so two calls at the same moment can't both take the last of the money.
      const reserved = await db.query(
        `insert into spending (day, paise) select ${TODAY}, $1::int where $1::int <= $2::int
         on conflict (day) do update set paise = spending.paise + excluded.paise
          where spending.paise + excluded.paise <= $2::int
         returning day`,
        [paise, dailyLimitPaise],
      )
      if (reserved.length === 0) throw new DailyLimitReached()
    },
    async giveBack(paise) {
      await db.query(`update spending set paise = greatest(0, paise - $1::int) where day = ${TODAY}`, [paise])
    },
  }
}
