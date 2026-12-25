import type { SafetyCategory } from '@anvaya/shared'
import type { DatabasePort } from '../../integrations/ports'
import { RULES_VERSION } from './rules'
import type { Verdict } from './rules'

type Seen = Verdict & { about: SafetyCategory | null }

const AGAIN_AFTER_MS = 100
/** Whoever was looking has stopped halfway by then. */
const LONGEST_LOOK = `interval '2 minutes'`

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** What was seen before, by fingerprint. Owns: safety_look. */
export function createLooks(db: DatabasePort) {
  /** Only one at a time gets it, together with the work of whoever began before. */
  async function claim(print: string): Promise<{ jobId: string | null } | null> {
    const [mine] = await db.query<{ jobId: string | null }>(
      `insert into safety_look (print, version) values ($1, $2)
       on conflict (print) do update set version = excluded.version, began_at = now(), verdict = null, about = null
        where case when safety_look.verdict is null then safety_look.began_at < now() - ${LONGEST_LOOK}
                   else safety_look.version <> excluded.version end
       returning listening as "jobId"`,
      [print, RULES_VERSION],
    )
    return mine ?? null
  }

  async function find(print: string): Promise<Seen | null> {
    const [seen] = await db.query<Seen>(
      `select verdict, about, help, sure from safety_look where print = $1 and version = $2 and verdict is not null`,
      [print, RULES_VERSION],
    )
    return seen ?? null
  }

  return {
    noteListening: async (print: string, jobId: string | null) => {
      await db.query('update safety_look set listening = $2 where print = $1', [print, jobId])
    },

    /** However many ask at the same moment, one looks and the others wait for that. */
    async once(print: string, look: (jobId: string | null) => Promise<Verdict>): Promise<Verdict> {
      for (;;) {
        const mine = await claim(print)
        if (mine) {
          try {
            const { verdict, about, help, sure } = await look(mine.jobId)
            await db.query(
              `update safety_look set verdict = $2, about = $3, help = $4, sure = $5, listening = null where print = $1`,
              [print, verdict, about, help, sure],
            )
            return { verdict, about, help, sure }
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
