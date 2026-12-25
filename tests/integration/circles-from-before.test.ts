import { cp, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { countOf, daysPass } from '../support/housekeeping'
import { migrate } from '../support/migrate'
import { temporaryFolders } from '../support/temporary'
import { createWorld } from '../support/world'

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
/** The last change before anybody noted when a circle was opened. */
const LAST = '0011'
const newFolder = temporaryFolders()

it('a circle older than the note of when it was opened gets its full time first', async () => {
  const names = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).toSorted()
  const folder = await newFolder()
  for (const name of names.filter((one) => one.slice(0, 4) <= LAST)) {
    await cp(join(MIGRATIONS, name), join(folder, name))
  }
  const db = await migrate(folder)
  await db.exec(`insert into circle (name, created_at) values ('Raman family', now() - interval '900 days')`)
  for (const name of names.filter((one) => one.slice(0, 4) > LAST)) {
    await db.exec(await readFile(join(MIGRATIONS, name), 'utf8'))
  }

  const world = await createWorld({ db, keep: { quietCircles: 30 } })
  await daysPass(world, 29)
  expect(countOf(await world.cleanUp(), 'quietCircles')).toBe(0)
  await daysPass(world, 2)
  expect(countOf(await world.cleanUp(), 'quietCircles')).toBe(1)
  await db.close()
}, 30_000)
