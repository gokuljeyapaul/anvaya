import { AiFailed, MOST_STILLS } from '../../integrations/ports'
import type { DatabasePort, SafetyPrices } from '../../integrations/ports'

export interface SafetyLimits {
  /** For everybody together, and for one person. */
  safetyDailyLimitPaise: number
  safetyPersonDailyPaise: number
}

/** The longest recording or film, in minutes, whose check fits into one person's day, with a look at all of it. */
export function longestMinutes({ safetyPersonDailyPaise }: SafetyLimits, prices: SafetyPrices): number {
  const looks = MOST_STILLS * prices.lookAtPicture + prices.lookAtWords
  return Math.max(1, Math.floor((safetyPersonDailyPaise - looks) / prices.listenPerMinute))
}

/** Counted a little differently by each phone. */
export const isTooLong = (seconds: number | null, minutes: number) => (seconds ?? 0) > minutes * 60 + 1

export class NoMoneyForSafety extends Error {
  override readonly name = 'NoMoneyForSafety'
}

const EVERYBODY = '00000000-0000-0000-0000-000000000000'
/** Pays for the strict look at files that people reported, so that neither they nor whoever shares those can use up more. */
export const FOR_REPORTED = '00000000-0000-0000-0000-000000000002'
/** The rest is only for words, so an ordinary message still opens when others have shared a lot. */
const BUT_FOR_WORDS = 4 / 5
export const TODAY = `(now() at time zone 'Asia/Kolkata')::date`

/** Apart from the money for stories, so that neither uses up the other. Owns: safety_spending. */
export function createSafetyMoney(db: DatabasePort, limits: SafetyLimits) {
  /** One statement, so two at the same moment can't both take the last of it. */
  async function take(tx: DatabasePort, who: string, paise: number, most: number) {
    const taken = await tx.query(
      `insert into safety_spending (day, person_id, paise) select ${TODAY}, $1::uuid, $2::int where $2::int <= $3::int
       on conflict (day, person_id) do update set paise = safety_spending.paise + excluded.paise
        where safety_spending.paise + excluded.paise <= $3::int
       returning 1`,
      [who, paise, most],
    )
    if (taken.length === 0) throw new NoMoneyForSafety()
  }

  const correct = (person: string | null, paise: number) =>
    db.query(
      `update safety_spending set paise = greatest(0, paise + $2::int)
        where day = ${TODAY} and person_id = any($1::uuid[])`,
      [[person, EVERYBODY].filter((one) => one !== null), paise],
    )

  return {
    correct,

    /** Of one person's share of today. */
    async left(person: string | null): Promise<number> {
      const [spent] = await db.query<{ paise: number }>(
        `select paise from safety_spending where day = ${TODAY} and person_id = $1`,
        [person],
      )
      return limits.safetyPersonDailyPaise - (spent?.paise ?? 0)
    },

    /** Pays first, and takes it back if the call surely cost nothing. */
    async pay<T>(
      person: string | null,
      { paise, isForWords }: { paise: number; isForWords: boolean },
      work: () => Promise<T>,
    ): Promise<T> {
      const everybodys = limits.safetyDailyLimitPaise * (isForWords ? 1 : BUT_FOR_WORDS)
      await db.transaction(async (tx) => {
        // Their share first, always, so two can't wait for each other.
        if (person !== null) await take(tx, person, paise, limits.safetyPersonDailyPaise)
        await take(tx, EVERYBODY, paise, Math.floor(everybodys))
      })
      try {
        return await work()
      } catch (error) {
        if (error instanceof AiFailed && !error.failure.charged) await correct(person, -paise)
        throw error
      }
    },
  }
}

/** It says who shared, so it goes as soon as the day is over. As SQL. */
export const OLD_DAYS_GO = `delete from safety_spending where day < ${TODAY}`

export type SafetyMoney = ReturnType<typeof createSafetyMoney>
