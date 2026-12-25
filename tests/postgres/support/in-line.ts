import type { RealDatabase } from './database'
import { transaction } from './database'

type Change = () => Promise<unknown>

/** Keeps one row until each of these waits in line for it, in this order, and then lets go. */
export async function inLine(
  { pool, heldUp }: RealDatabase,
  hold: { table: string; id: string },
  ...changes: Change[]
): Promise<void> {
  const under: Promise<unknown>[] = []
  await transaction(pool, async (tx) => {
    await tx.query(`select 1 from ${hold.table} where id = $1 for update`, [hold.id])
    for (const change of changes) {
      under.push(change())
      await heldUp(under.length)
    }
  }).finally(() => Promise.allSettled(under))
  await Promise.all(under)
}
