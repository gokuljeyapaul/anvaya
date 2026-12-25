import { cp, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { newPerson } from '../support/circles'
import { migrate } from '../support/migrate'
import { must } from '../support/people'
import { temporaryFolders } from '../support/temporary'
import { joins, seesIn, seeTimeline } from '../support/timelines'
import { createWorld } from '../support/world'

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
const newFolder = temporaryFolders()

it('stories confirmed before there were timelines are on them', async () => {
  const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).toSorted()
  const sql = await Promise.all(files.map((name) => readFile(join(MIGRATIONS, name), 'utf8')))
  const first = sql.findIndex((one) => /create table (?:if not exists )?"?post"?\s*\(/i.test(one))
  expect(first, 'the change that brings posts').toBeGreaterThan(0)

  const folder = await newFolder()
  for (const name of files.slice(0, first)) await cp(join(MIGRATIONS, name), join(folder, name))
  const db = await migrate(folder)
  await db.exec(`
    insert into circle (name) values ('Raman family');
    insert into person (name, language) values ('Arjun', 'en-IN'), ('Raman', 'ta-IN');
    insert into circle_member (circle_id, person_id, role) select circle.id, person.id, 'core' from circle, person;
    insert into thread (circle_id, asked_by, teller_id)
      select circle.id, asker.id, teller.id from circle, person asker, person teller
       where asker.name = 'Arjun' and teller.name = 'Raman';
    insert into turn (thread_id, author_id, kind, text, created_at)
      select id, asked_by, 'question', 'What happened to my tooth?', '2026-03-01' from thread;
    insert into turn (thread_id, author_id, kind, audio_path, speaker_confirmed_by, created_at)
      select id, teller_id, 'story', 'raman/tooth', asked_by, '2026-03-02' from thread`)
  for (const one of sql.slice(first)) await db.exec(one)

  const world = await createWorld({ db })
  const meera = await newPerson(world, 'Meera')
  const { rows } = await db.query<Pick<Circle, 'id'>>('select id from circle')
  const circle = rows[0]
  if (!circle) throw new Error('The circle is gone')
  await joins(world, circle, meera)
  expect(await seesIn(meera.call, circle)).toEqual(['story', 'question'])
  const [story] = must(await seeTimeline(meera.call)).items
  expect(story?.arrivedAt.slice(0, 4)).toBe('2026')
  await db.close()
}, 30_000)
