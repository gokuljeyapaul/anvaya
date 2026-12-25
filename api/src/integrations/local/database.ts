import { PGlite } from '@electric-sql/pglite'
import type { Transaction } from '@electric-sql/pglite'
import { migrate } from '../migrations'
import type { DatabasePort } from '../ports'

/** Real Postgres inside this program. Without a folder, it is forgotten when the server stops. */
export async function openDatabase(
  migrations: string,
  folder?: string,
): Promise<{ database: DatabasePort; close: () => Promise<void> }> {
  const db = await PGlite.create(folder)
  try {
    await migrate(
      (work) =>
        db.transaction((tx) =>
          work(async <Row>(sql: string, params?: unknown[]) => {
            const answers = params ? [await tx.query<Row>(sql, params)] : await tx.exec(sql)
            return (answers.at(-1)?.rows ?? []) as Row[]
          }),
        ),
      migrations,
    )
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
