import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, it } from 'vitest'

const migrations = new URL('../../db/migrations/', import.meta.url)
const FIRST = '0050'
let db: PGlite

const apply = async (isDue: (name: string) => boolean) => {
  const names = (await readdir(migrations)).filter((name) => name.endsWith('.sql') && isDue(name)).sort()
  for (const name of names) await db.exec(await readFile(new URL(name, migrations), 'utf8'))
}

beforeAll(async () => {
  db = await PGlite.create()
  await apply((name) => name < FIRST)
}, 60_000)
afterAll(() => db.close())

it('what was closed because of a child before there were admins waits for them', async () => {
  const [author, post] = [crypto.randomUUID(), crypto.randomUUID()]
  await db.exec(`
    insert into person (id, name, language) values ('${author}', 'Arjun', 'en-IN');
    insert into post (id, author_id, text) values ('${post}', '${author}', 'The sea');
    insert into safety_check (post_id, author_id, content, status, about)
      values ('${post}', '${author}', 'as it was', 'for_admin', 'child_sexual');
    insert into child_case (kind, thing_id, author_id, words, paths) values ('post', '${post}', '${author}', 'The sea', '{a/1}')`)
  await apply((name) => name >= FIRST)

  const cases = await db.query(
    'select why, content, decision, author_id, file_kinds, child_case_id is not null as kept from admin_case',
  )
  expect(cases.rows).toEqual([
    { why: 'child', content: 'as it was', decision: 'waiting', author_id: author, file_kinds: ['picture'], kept: true },
  ])
}, 60_000)
