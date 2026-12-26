import { cp, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { migrate } from '../support/migrate'
import { temporaryFolders } from '../support/temporary'

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
/** The last change while a child had one adult, and was allowed wherever that one could post. */
const LAST = '0112'
const newFolder = temporaryFolders()
const id = (last: number) => `00000000-0000-4000-8000-${String(last).padStart(12, '0')}`
const MEERA = id(1)
const HOME = id(3)
const COUSINS = id(4)
const LEFT = id(5)
const KAVYA = id(6)
const BUJJI = id(7)
const POST = id(10)
const SCHOOL = id(11)
const THREAD = id(12)
const OFFICE = id(14)
const UNHEARD = id(15)

it('a child from before is allowed only where everybody knows of them from their adult, and that adult is their parent', async () => {
  const names = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).toSorted()
  const folder = await newFolder()
  for (const name of names.filter((one) => one.slice(0, 4) <= LAST)) {
    await cp(join(MIGRATIONS, name), join(folder, name))
  }
  const db = await migrate(folder)
  await db.exec(`
    insert into person (id, name, language) values ('${MEERA}', 'Meera', 'en-IN');
    insert into circle (id, name) values ('${HOME}', 'Family'), ('${COUSINS}', 'Cousins'), ('${LEFT}', 'Left'), ('${SCHOOL}', 'School'), ('${OFFICE}', 'Office');
    insert into circle_member (circle_id, person_id, role) select circle.id, person.id, 'core' from circle, person;
    insert into child (id, circle_id, guardian_id, name, age_band)
      values ('${KAVYA}', '${HOME}', '${MEERA}', 'Kavya', '4-6'), ('${BUJJI}', '${HOME}', '${MEERA}', 'Bujji', '0-3');
    insert into post (id, author_id, text, child_id) values ('${POST}', '${MEERA}', 'A drawing', '${KAVYA}');
    insert into post_circle (post_id, circle_id) values ('${POST}', '${COUSINS}'), ('${POST}', '${LEFT}');
    update circle_member set removed_at = now() where circle_id = '${LEFT}';
    insert into safety_check (post_id, author_id, content, status) values ('${POST}', '${MEERA}', 'x', 'fine');
    insert into thread (id, circle_id, asked_by, teller_id, title) values ('${THREAD}', '${SCHOOL}', '${MEERA}', '${MEERA}', 'Drawing'), ('${UNHEARD}', '${OFFICE}', '${MEERA}', '${MEERA}', null);
    insert into turn (id, thread_id, author_id, kind, text, child_id)
      select gen_random_uuid(), id, '${MEERA}', 'question', 'What did you draw?', '${KAVYA}' from thread;
    insert into turn (thread_id, author_id, kind, text, speaker_confirmed_by, speaker_confirmed_at)
      values ('${THREAD}', '${MEERA}', 'story', 'The sea', '${MEERA}', now());
    insert into safety_check (thread_id, author_id, content, status) values ('${THREAD}', '${MEERA}', 'x', 'fine');`)
  const rows = async (sql: string) => (await db.query(sql)).rows
  const checks = 'select kind, thing_id, status from safety_check order by thing_id'
  const before = await rows(checks)

  for (const name of names.filter((one) => one.slice(0, 4) > LAST)) {
    await db.exec(await readFile(join(MIGRATIONS, name), 'utf8'))
  }
  expect(await rows('select child_id, person_id, agreed_at is not null as agreed from guardian order by 1')).toEqual(
    [KAVYA, BUJJI].map((child_id) => ({ child_id, person_id: MEERA, agreed: true })),
  )
  const allowed = [COUSINS, SCHOOL].map((circle_id) => ({ child_id: KAVYA, circle_id, person_id: MEERA }))
  expect(await rows('select child_id, circle_id, person_id from child_circle order by circle_id')).toEqual(allowed)
  expect(await rows(checks)).toEqual(before)
  expect(await rows('select id from circle where without_children')).toEqual([])
  await db.close()
}, 60_000)
