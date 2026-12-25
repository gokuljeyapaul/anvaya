import type { RealDatabase } from './database'
import { transaction } from './database'

type Change = () => Promise<unknown>

/** Keeps one row, or all of somebody's, until each of these waits in line for it, in this order, and then lets go. */
export async function inLine(
  { pool, heldUp }: RealDatabase,
  hold: { table: string; id: string; column?: 'id' | 'person_id' },
  ...changes: Change[]
): Promise<void> {
  const under: Promise<unknown>[] = []
  await transaction(pool, async (tx) => {
    await tx.query(`select 1 from ${hold.table} where ${hold.column ?? 'id'} = $1 for update`, [hold.id])
    for (const change of changes) {
      under.push(change())
      await heldUp(under.length)
    }
  }).finally(() => Promise.allSettled(under))
  await Promise.all(under)
}

/**
 * Stops an account that is closing where it has deleted its circle and waits for the person themselves. Then something
 * else begins, and has to wait as well. In the wrong order, each of the two would now wait for the other.
 */
export async function whileClosing(
  { pool, heldUp }: RealDatabase,
  personId: string,
  closes: Change,
  begins: Change,
): Promise<void> {
  const under: Promise<unknown>[] = []
  await transaction(pool, async (tx) => {
    await tx.query('select 1 from person where id = $1 for key share', [personId])
    under.push(closes())
    await heldUp(1)
    under.push(begins())
    await heldUp(2)
  }).finally(() => Promise.allSettled(under))
  await Promise.all(under)
}
