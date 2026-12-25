import { fileURLToPath } from 'node:url'
import * as consent from '../../api/src/core/consent'
import { openDatabase } from '../../api/src/integrations/local'

type Prove = (db: Awaited<ReturnType<typeof openDatabase>>['database'], personId: string) => Promise<unknown>
let proof: Promise<unknown> | undefined

/** A made-up person says yes in an empty database, because there is no other way to get a proof. */
export function agreed(): Promise<unknown> {
  proof ??= sayYes()
  return proof
}

async function sayYes(): Promise<unknown> {
  const { database, close } = await openDatabase(fileURLToPath(new URL('../../db/migrations', import.meta.url)))
  const id = crypto.randomUUID()
  await database.query(`insert into person (id, name, language, login_id) values ($1, 'Nobody', 'ta-IN', $1)`, [id])
  await database.query(`insert into consent (person_id, kind, granted) values ($1, 'voice_cloning', true)`, [id])
  const prove = new Map<string, unknown>(Object.entries(consent)).get('voiceConsent') as Prove
  const yes = await prove(database, id)
  await close()
  return yes
}
