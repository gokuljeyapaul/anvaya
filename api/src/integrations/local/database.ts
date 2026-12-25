import { PGlite } from '@electric-sql/pglite'
import type { Transaction } from '@electric-sql/pglite'
import type { DatabasePort } from '../ports'
import { migrate } from './migrations'

/** Real Postgres inside this program. Without a folder, it is forgotten when the server stops. */
export async function openDatabase(
  migrations: string,
  folder?: string,
): Promise<{ database: DatabasePort; close: () => Promise<void> }> {
  const db = await PGlite.create(folder)
  try {
    await migrate(db, migrations)
  } catch (error) {
    await db.close()
    throw error
  }
  return { database: asPort(db), close: () => db.close() }
}

function asPort(db: PGlite | Transaction): DatabasePort {
  return {
    query: async <Row>(sql: string, params: readonly unknown[] = []) => (await db.query<Row>(sql, [...params])).rows,
    transaction: (work) => ('transaction' in db ? db.transaction((tx) => work(asPort(tx))) : work(asPort(db))),
  }
}
