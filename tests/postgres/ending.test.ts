import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import type { PoolClient } from 'pg'
import { expect, it } from 'vitest'
import { endsQuietly, serverIn } from './support/database'

const CUT = new Error('terminating connection due to administrator command')

it('a connection cut after the end is no problem, and one cut during a test always is', async () => {
  const pool = new Pool({ connectionString: serverIn(process.env).href, application_name: randomUUID() })
  const end = endsQuietly(pool)
  const client: PoolClient = await pool.connect()
  const cuts = [() => client.emit('error', CUT), () => pool.emit('error', CUT, client)]
  for (const cut of cuts) expect(cut).toThrow(CUT)
  client.release()
  await end()
  for (const cut of cuts) expect(cut).not.toThrow()
})
