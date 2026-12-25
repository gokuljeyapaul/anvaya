import type { PersonId } from '@anvaya/shared'
import type { DatabasePort } from '../integrations/ports'

export class DailyLimitReached extends Error {}
/** What one person may use in a day, when no setting says otherwise. */
export const DAILY_SHARE_PAISE = 2000

export interface DailyLimits {
  /** For everybody together. */
  dailyLimitPaise: number
  /** For one person, so that nobody uses up what is there for all. */
  dailySharePaise: number
}

export interface Spending {
  /** Sets money aside before a paid call. Throws DailyLimitReached when they, or everybody, have too little left today. */
  reserve: (paise: number) => Promise<void>
  /**
   * Corrects the day once the real cost is known: up when it cost more, even past the limit, or down when it cost less.
   * Pass a transaction to correct it only if the rest of that work is kept.
   */
  correct: (paise: number, tx?: DatabasePort) => Promise<void>
}

const TODAY = `(now() at time zone 'Asia/Kolkata')::date`

/** Whose share of the day it is. */
export interface Share {
  /** Null for someone who has left meanwhile: then only the whole day is counted. */
  pays: PersonId | null
  /** Not their own share, but the one of everybody who answers through their private links. */
  byLinks?: boolean
}

export function createSpending(
  db: DatabasePort,
  { dailyLimitPaise, dailySharePaise }: DailyLimits,
  { pays: person, byLinks = false }: Share,
): Spending {
  /** Their share first, always, so two at once can't wait for each other. */
  async function reserveBoth(tx: DatabasePort, paise: number): Promise<void> {
    // Each is one statement, so two calls at the same moment can't both take the last of the money.
    const share = await tx.query(
      `insert into spending_share (person_id, day, by_links, paise) select $1::uuid, ${TODAY}, $4, $2::int
        where $1::uuid is not null and $2::int <= $3::int
       on conflict (person_id, day, by_links) do update set paise = spending_share.paise + excluded.paise
        where spending_share.paise + excluded.paise <= $3::int
       returning 1`,
      [person, paise, dailySharePaise, byLinks],
    )
    if (person !== null && share.length === 0) throw new DailyLimitReached()
    const all = await tx.query(
      `insert into spending (day, paise) select ${TODAY}, $1::int where $1::int <= $2::int
       on conflict (day) do update set paise = spending.paise + excluded.paise
        where spending.paise + excluded.paise <= $2::int
       returning 1`,
      [paise, dailyLimitPaise],
    )
    // This undoes their share too.
    if (all.length === 0) throw new DailyLimitReached()
  }

  return {
    reserve: (paise) => db.transaction((tx) => reserveBoth(tx, paise)),
    async correct(paise, tx = db) {
      // One statement for both, so it is right with or without a transaction around it.
      await tx.query(
        `with share as (
           insert into spending_share (person_id, day, by_links, paise)
           select $2::uuid, ${TODAY}, $3, greatest(0, $1::int) where $2::uuid is not null
           on conflict (person_id, day, by_links) do update set paise = greatest(0, spending_share.paise + $1::int)
           returning 1)
         insert into spending (day, paise) select ${TODAY}, greatest(0, $1::int) from (select count(*) from share) as counted
         on conflict (day) do update set paise = greatest(0, spending.paise + $1::int)`,
        [paise, person, byLinks],
      )
    },
  }
}

/** For an account that closes. */
export async function forgetSpendingOf(tx: DatabasePort, person: PersonId): Promise<void> {
  await tx.query('delete from spending_share where person_id = $1', [person])
  await tx.query('delete from served where person_id = $1', [person])
}
