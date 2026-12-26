import type { DatabasePort } from '../../integrations/ports'
import { PlainError } from '../plain-error'

/** Keeps every free allowance of a month below a tenth. docs/GOING_LIVE.md has the sums. */
const DAILY_MAX = 3
const MONTHLY_MAX = 40
/** Longer than both halves of a live test together may take. After that its machine must have died. */
const LONGEST_MINUTES = 40

const TABLE = `create table if not exists building.live_test (
  run text not null,
  began_at timestamptz not null default now(),
  ended_at timestamptz
)`
const OTHERS = `select 1 from building.live_test
  where run <> $1 and ended_at is null and began_at > now() - ${String(LONGEST_MINUTES)} * interval '1 minute'`

const enough = (most: number, when: string) =>
  new PlainError(`There were ${String(most)} live tests ${when}, and that is the most. Nothing was started.`)

/** One live test at a time, and only a few in a day, however they end. The place must have its mark. */
export const beginTurn = (db: DatabasePort, run: string) =>
  db.transaction(async (tx) => {
    // Its row can't be changed, so holding it only makes the next one wait.
    await tx.query('select 1 from building.purpose for update')
    await refuseWhileBusy(tx, run)
    await tx.query(TABLE)
    await tx.query(`delete from building.live_test where began_at < now() - interval '31 days'`)
    const [ran = { today: 0, month: 0 }] = await tx.query<{ today: number; month: number }>(
      `select count(*) filter (where began_at > now() - interval '1 day')::int as today, count(*)::int as month
         from building.live_test`,
    )
    if (ran.today >= DAILY_MAX) throw enough(DAILY_MAX, 'today')
    if (ran.month >= MONTHLY_MAX) throw enough(MONTHLY_MAX, 'in the last 31 days')
    await tx.query('insert into building.live_test (run) values ($1)', [run])
  })

export async function refuseWhileBusy(db: DatabasePort, run: string): Promise<void> {
  if (!(await isCounting(db)) || (await db.query(OTHERS, [run])).length === 0) return
  throw new PlainError(
    `The place is being used by another live test. Try again in ${String(LONGEST_MINUTES)} minutes at the latest.`,
  )
}

export async function endTurn(db: DatabasePort, run: string): Promise<void> {
  if (await isCounting(db)) {
    await db.query('update building.live_test set ended_at = now() where run = $1 and ended_at is null', [run])
  }
}

async function isCounting(db: DatabasePort): Promise<boolean> {
  const [table] = await db.query<{ isThere: boolean }>(
    `select to_regclass('building.live_test') is not null as "isThere"`,
  )
  return table?.isThere ?? false
}
