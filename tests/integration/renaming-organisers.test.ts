import { cp, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { migrate } from '../support/migrate'
import { temporaryFolders } from '../support/temporary'

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
const newFolder = temporaryFolders()

it('a circle begun before core members existed keeps the person who runs it', async () => {
  const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).toSorted()
  const before = files.filter((name) => name < '0008')
  const folder = await newFolder()
  for (const name of before) await cp(join(MIGRATIONS, name), join(folder, name))
  const db = await migrate(folder)
  await db.exec(`
    with someone as (insert into person (name, language) values ('Arjun', 'en-IN') returning id),
         somewhere as (insert into circle (name) values ('Raman family') returning id)
    insert into circle_member (circle_id, person_id, role)
      select somewhere.id, someone.id, 'organiser' from someone, somewhere`)

  for (const name of files.slice(before.length)) await db.exec(await readFile(join(MIGRATIONS, name), 'utf8'))
  expect((await db.query('select role from circle_member')).rows).toEqual([{ role: 'core' }])
  await db.close()
}, 30_000)
