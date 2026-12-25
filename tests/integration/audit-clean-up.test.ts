import { expect, it } from 'vitest'
import { newPerson } from '../support/circles'
import { countOf, daysPass } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { sends } from '../support/media'
import { createWorld } from '../support/world'

/** Security audit. This passes while the hole is open: it describes what happens today. */
it('TODAY: with an old copy of the database, the clean-up removes every file that is newer than the copy', async () => {
  const world = await createWorld()
  const { call } = await newPerson(world, 'Diya')
  const ids: string[] = []
  for (let i = 0; i < 12; i += 1) ids.push(await sends(world, call, jpeg(), { contentType: 'image/jpeg' }))
  // The database is restored from a backup made when there was only one picture.
  await world.db.query('delete from media where id <> $1', [ids[0]])
  await daysPass(world, 2)
  // The one it knows is new enough not to count as an unused upload.
  await world.db.exec('update media set created_at = now(), arrived_at = now()')
  expect(world.files.stored.size).toBe(12)

  const report = await world.cleanUp()
  expect(countOf(report, 'lostFiles')).toBe(11)
  expect(world.files.stored.size).toBe(1)
})
