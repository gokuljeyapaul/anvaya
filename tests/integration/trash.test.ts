import { expect, it } from 'vitest'
import { createTrash } from '../../api/src/core/trash'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { createTestDatabase } from '../support/database'
import { createStorage } from '../support/storage'

const PIECE = 'readings/a-tale/0'

/** Somebody deletes a reading while a worker is still writing it. */
it('a file written again while its earlier copy was being removed goes as well', async () => {
  const pg = await createTestDatabase()
  const query = async <Row>(sql: string, params: readonly unknown[] = []) =>
    (await pg.query<Row>(sql, [...params])).rows
  const db: DatabasePort = {
    query,
    transaction: (work) => work({ query, transaction: () => Promise.reject(new Error()) }),
  }
  const files = createStorage()
  const writes = () => files.write({ path: PIECE, content: new ArrayBuffer(8), contentType: 'audio/mpeg' })

  let isRemoved = false
  const remove = async (paths: string[]) => {
    await files.remove(paths)
    if (isRemoved) return
    isRemoved = true
    // The old one is gone, but isn't crossed off the list yet.
    await writes()
    await trash.add(db, [PIECE])
  }
  const problems: unknown[] = []
  const trash = createTrash({ db, files: { remove }, report: (error) => problems.push(error) })

  await writes()
  await trash.add(db, [PIECE])
  await trash.empty()
  expect(isRemoved).toBe(true)
  await trash.empty()
  expect([...files.stored]).toEqual([])
  expect(await query('select path from file_to_delete')).toEqual([])
  expect(problems).toEqual([])
})
