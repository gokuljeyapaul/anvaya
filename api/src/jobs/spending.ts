import type { DatabasePort } from '../integrations/ports'

export class DailyLimitReached extends Error {}

export interface Spending {
  /** Sets money aside before a paid call. Throws DailyLimitReached when there isn't enough left today. */
  reserve: (paise: number) => Promise<void>
  /**
   * Corrects the day once the real cost is known: up when it cost more, even past the limit, or down when it cost less.
   * Pass a transaction to correct it only if the rest of that work is kept.
   */
  correct: (paise: number, tx?: DatabasePort) => Promise<void>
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
    async correct(paise, tx = db) {
      await tx.query(
        `insert into spending (day, paise) values (${TODAY}, greatest(0, $1::int))
         on conflict (day) do update set paise = greatest(0, spending.paise + $1::int)`,
        [paise],
      )
    },
  }
}
