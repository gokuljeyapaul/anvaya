import { cp, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { IDS } from '../support/api'
import { migrate } from '../support/migrate'
import { temporaryFolders } from '../support/temporary'

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
/** The last change while a word had only one keeper. */
const LAST = '0021'
const TOLD = { language: 'en-IN', words: ['Did', 'you', 'cry?'].map((text) => ({ text, startMs: 0, endMs: 400 })) }
const newFolder = temporaryFolders()

it('a word kept before several people could keep it still has its keeper', async () => {
  const names = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).toSorted()
  const folder = await newFolder()
  for (const name of names.filter((one) => one.slice(0, 4) <= LAST)) {
    await cp(join(MIGRATIONS, name), join(folder, name))
  }
  const db = await migrate(folder)
  await db.exec(`
    insert into person (id, name, language) values ('${IDS.arjun}', 'Arjun', 'en-IN'), ('${IDS.appa}', 'Raman', 'ta-IN');
    insert into circle (id, name) values ('${IDS.circle}', 'Raman family');
    insert into circle_member (circle_id, person_id, role) values
      ('${IDS.circle}', '${IDS.arjun}', 'core'), ('${IDS.circle}', '${IDS.appa}', 'member');
    insert into thread (id, circle_id, asked_by, teller_id)
      values ('${IDS.thread}', '${IDS.circle}', '${IDS.arjun}', '${IDS.appa}');
    insert into turn (id, thread_id, author_id, kind, text)
      values ('${IDS.turn}', '${IDS.thread}', '${IDS.arjun}', 'question', 'Did you cry?');
    insert into derived (turn_id, kind, content) values ('${IDS.turn}', 'transcript', '${JSON.stringify(TOLD)}');
    insert into kept_word (turn_id, word, kept_by) values
      ('${IDS.turn}', 0, '${IDS.arjun}'), ('${IDS.turn}', 1, '${IDS.appa}'), ('${IDS.turn}', 2, '${IDS.arjun}');`)
  const { rows: before } = await db.query('select id, word, kept_by as keeper from kept_word order by word')
  expect(before).toHaveLength(3)

  for (const name of names.filter((one) => one.slice(0, 4) > LAST)) {
    await db.exec(await readFile(join(MIGRATIONS, name), 'utf8'))
  }
  const { rows: after } = await db.query(
    `select kept_word.id, word, person_id as keeper from kept_word
       left join word_keeper on word_id = kept_word.id order by word`,
  )
  expect(after).toEqual(before)
  await db.close()
}, 30_000)
