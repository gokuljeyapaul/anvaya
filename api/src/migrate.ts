import { migrationsIn } from './choose-providers'
import { WrongSetting } from './choices'
import type { Settings } from './choices'
import { connectDatabase } from './connect-live'
import { MigrationStopped, migrate } from './integrations/migrations'
import type { InTransaction } from './integrations/migrations'
import type { DatabasePort } from './integrations/ports'
import { DatabaseFailed } from './integrations/supabase'

/** Brings the live database up to date. Says nothing private, because anybody can read our logs. The exit code. */
export async function migrateLive(settings: Settings, print: (text: string) => void): Promise<number> {
  try {
    const { database, close } = connectDatabase(settings)
    try {
      await migrate(through(database), migrationsIn(settings), (name) => {
        print(`Ran ${name}`)
      })
      print('The database is up to date.')
    } finally {
      await close()
    }
    return 0
  } catch (error) {
    print(whyNot(error))
    return 1
  }
}

const through =
  (database: DatabasePort): InTransaction =>
  (work) =>
    database.transaction((tx) => work((sql, params) => tx.query(sql, params)))

function whyNot(error: unknown): string {
  if (error instanceof WrongSetting) return error.briefly
  if (error instanceof MigrationStopped || error instanceof DatabaseFailed) return error.message
  return 'The migrations could not run.'
}
