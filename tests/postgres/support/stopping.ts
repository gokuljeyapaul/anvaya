import { AsyncLocalStorage } from 'node:async_hooks'
import type { DatabasePort } from '../../../api/src/integrations/ports'
import type { RealDatabase } from './database'

interface Stop {
  /** How many more of its questions to the database are answered before it stops. */
  left: number
  /** Only inside a transaction that has locked or changed something, where others may have to wait for it. */
  onlyHolding: boolean
  /**
   * Only right after something new may have been locked. For finding two that wait for each other, that is enough: after
   * a question that only reads, others would have to wait for just the same as at the stop before.
   */
  onlyLocking: boolean
  reached: (sql: string) => void
  goOn: Promise<void>
}

interface Where {
  after: number
  onlyHolding: boolean
  onlyLocking?: boolean
}

const LOCKS = /\bfor (no key )?update\b|\bfor (key )?share\b|^\s*(with|insert|update|delete)\b/i
/** The same, but a question that begins with `with` and only reads isn't one. */
const MAY_LOCK =
  /\bupdate\b|\bfor (key )?share\b|\binsert into\b|\bdelete from\b|\btruncate\b|\block table\b|\badvisory/i

const isPlace = ({ onlyHolding, onlyLocking }: Stop, holds: boolean, sql: string): boolean =>
  (holds || !onlyHolding) && (!onlyLocking || MAY_LOCK.test(sql))

/** Nothing here changes what is asked. It only lets a test hold one request still while another one runs. */
export function stoppable(port: DatabasePort): DatabasePort & { stop: typeof stop } {
  const stops = new AsyncLocalStorage<Stop>()

  function wrap(db: DatabasePort, isInside: boolean): DatabasePort {
    let holds = false
    return {
      query: async <Row>(sql: string, params?: readonly unknown[]) => {
        const rows = await db.query<Row>(sql, params)
        holds ||= isInside && LOCKS.test(sql)
        const asked = stops.getStore()
        if (asked && isPlace(asked, holds, sql)) {
          asked.left -= 1
          if (asked.left === 0) {
            asked.reached(sql)
            await asked.goOn
          }
        }
        return rows
      },
      transaction: (work) => db.transaction((tx) => work(wrap(tx, true))),
    }
  }

  /** Runs this until its question number `after` is answered. `at` is that question, or null when it ended first. */
  async function stop<T>(work: () => Promise<T>, { after, onlyHolding, onlyLocking = false }: Where) {
    let goOn = (): void => undefined
    let reached = (_sql: string): void => undefined
    const at = new Promise<string>((resolve) => (reached = resolve))
    const until = new Promise<void>((resolve) => (goOn = resolve))
    const ends = stops.run({ left: after, onlyHolding, onlyLocking, reached, goOn: until }, work)
    const where = await Promise.race([at, ends.then(() => null)])
    // What it left to be done in the background would stop there instead, with nobody to let it go on.
    if (where === null) goOn()
    return { at: where, goOn, ends }
  }

  return { ...wrap(port, false), stop }
}

/** Whether this ends by itself, or has to wait for somebody else's lock. */
export function endsAlone({ pool }: Pick<RealDatabase, 'pool'>, work: Promise<unknown>): Promise<boolean> {
  const waiting = `select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`
  const end = work.then(() => true)
  const look = async (): Promise<boolean> => {
    const hasEnded = await Promise.race([end, new Promise<false>((resolve) => setTimeout(resolve, 5, false))])
    if (hasEnded) return true
    return (await pool.query(waiting)).rows.length === 0 && look()
  }
  return look()
}
