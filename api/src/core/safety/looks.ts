import type { SafetyCategory } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { TODAY } from './money'
import { REPORTED, RULES_VERSION, SAID_BY_PEOPLE } from './rules'
import type { Verdict } from './rules'

type Seen = Verdict & { about: SafetyCategory | null }

/** What whoever looked before had paid for already. */
export interface Begun {
  /** The work at the service that writes down what is said. */
  jobId: string | null
  /** What was set aside for that. Null when it wasn't today. */
  paidToday: number | null
  /** What was said, when only the look at that is missing. */
  heard: string | null
}

const AGAIN_AFTER_MS = 100
/** Whoever was looking has stopped halfway by then. */
const LONGEST_LOOK = `interval '2 minutes'`

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** What was said goes with the look at it. When nobody came back for that, it goes after this. As SQL. */
export const OLD_WORDS_GO = `update safety_look set heard = null where heard is not null and heard_at < now() - interval '2 days'`

/** What was seen before, by fingerprint. Owns: safety_look. */
export function createLooks(db: DatabasePort) {
  /** Only one at a time gets it, together with the work of whoever began before. */
  async function claim(print: string): Promise<Begun | null> {
    const [mine] = await db.query<Begun>(
      `insert into safety_look (print, version) values ($1, $2)
       on conflict (print) do update set version = excluded.version, began_at = now(), verdict = null, about = null
        where case when safety_look.verdict is null then safety_look.began_at < now() - ${LONGEST_LOOK}
                   else safety_look.version < excluded.version end
       returning listening as "jobId", case when paid_on = ${TODAY} then paid end as "paidToday", heard`,
      [print, RULES_VERSION],
    )
    return mine ?? null
  }

  async function find(print: string): Promise<Seen | null> {
    const [seen] = await db.query<Seen>(
      `select verdict, about, help, sure, intimate from safety_look
        where print = $1 and version >= $2 and verdict is not null`,
      [print, RULES_VERSION],
    )
    return seen ?? null
  }

  return {
    noteListening: async (print: string, jobId: string | null, paid: number) => {
      await db.query(`update safety_look set listening = $2, paid_on = ${TODAY}, paid = $3 where print = $1`, [
        print,
        jobId,
        paid,
      ])
    },
    /** People reported it, and from now on it is closed wherever it comes up again. */
    noteReported: async (print: string) => {
      const { verdict, about, sure, intimate } = REPORTED
      await db.query(
        `insert into safety_look (print, version, verdict, about, sure, intimate) values ($1, $2, $3, $4, $5, $6)
         on conflict (print) do update set version = excluded.version, verdict = excluded.verdict, about = excluded.about,
                sure = excluded.sure, intimate = excluded.intimate`,
        [print, SAID_BY_PEOPLE, verdict, about, sure, intimate],
      )
    },
    forgetReported: async (print: string) => {
      await db.query('delete from safety_look where print = $1 and version = $2', [print, SAID_BY_PEOPLE])
    },
    noteHeard: async (print: string, text: string) => {
      await db.query('update safety_look set heard = $2, heard_at = now(), listening = null where print = $1', [
        print,
        text,
      ])
    },

    /** However many ask at the same moment, one looks and the others wait for that. */
    async once(print: string, look: (begun: Begun) => Promise<Verdict>): Promise<Verdict> {
      for (;;) {
        const mine = await claim(print)
        if (mine) {
          try {
            const { verdict, about, help, sure, intimate } = await look(mine)
            await db.query(
              `update safety_look set verdict = $2, about = $3, help = $4, sure = $5, intimate = $6,
                      listening = null, heard = null
                where print = $1 and version = $7`,
              [print, verdict, about, help, sure, intimate, RULES_VERSION],
            )
            return { verdict, about, help, sure, intimate }
          } catch (error) {
            await db.query(`update safety_look set began_at = '-infinity' where print = $1`, [print])
            throw error
          }
        }
        const seen = await find(print)
        if (seen) return seen
        await sleep(AGAIN_AFTER_MS)
      }
    },
  }
}
