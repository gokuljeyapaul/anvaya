import type { PGlite, Transaction } from '@electric-sql/pglite'
import type { DatabasePort } from '../../api/src/integrations/ports'

type Note = (sql: string) => void | Promise<void>

/** `changed` gets the size of each change: a whole transaction, or a query on its own. */
export function asPort(db: PGlite | Transaction, note: Note, changed: number[]): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) => {
      await note(sql)
      const { rows, affectedRows = 0 } = await db.query<Row>(sql, [...params])
      if (!/^\s*select/i.test(sql)) changed.push(affectedRows)
      return rows
    },
    transaction: async (work) => {
      if (!('transaction' in db)) return work(asPort(db, note, changed))
      const inside: number[] = []
      const result = await db.transaction((tx) => work(asPort(tx, note, inside)))
      changed.push(inside.reduce((sum, rows) => sum + rows, 0))
      return result
    },
  }
}
