import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeEach, expect, it } from 'vitest'

const migrations = new URL('../../db/migrations/', import.meta.url)
const FIRST = '0050'
const TIME = 60_000
let db: PGlite

const apply = async (isDue: (name: string) => boolean) => {
  const names = (await readdir(migrations)).filter((name) => name.endsWith('.sql') && isDue(name)).sort()
  for (const name of names) await db.exec(await readFile(new URL(name, migrations), 'utf8'))
}
const [author, post] = [crypto.randomUUID(), crypto.randomUUID()]

beforeEach(async () => {
  db = await PGlite.create()
  await apply((name) => name < FIRST)
  await db.exec(`
    insert into person (id, name, language) values ('${author}', 'Arjun', 'en-IN');
    insert into post (id, author_id, text) values ('${post}', '${author}', 'The sea');`)
}, TIME)
afterEach(() => db.close())

it(
  'every child case from before waits for an admin, also when one post had two',
  async () => {
    await db.exec(`
      insert into safety_check (post_id, author_id, content, status, about)
        values ('${post}', '${author}', 'as it was', 'for_admin', 'child_sexual');
      insert into child_case (kind, thing_id, author_id, words, paths, found_at) values
        ('post', '${post}', '${author}', 'The first', '{a/1}', now() - interval '1 day'),
        ('post', '${post}', '${author}', 'The second', '{a/2}', now())`)
    await apply((name) => name >= FIRST)
    const { rows } = await db.query<{ words: string }>(
      `select words from child_case where not exists (select 1 from admin_case where child_case_id = child_case.id)`,
    )
    expect(rows).toEqual([])
  },
  TIME,
)

it(
  'it keeps every status, file and report there was, and the app may do all but change what admins did (held)',
  async () => {
    const statuses = [
      'checking',
      'waiting',
      'too_long',
      'taken_back',
      'unsure',
      'held',
      'reported',
      'for_admin',
      'fine',
    ]
    for (const status of statuses)
      await db.exec(`with made as (insert into post (author_id, text) values ('${author}', '${status}') returning id)
        insert into safety_check (post_id, author_id, content, status) select id, '${author}', '${status}', '${status}' from made`)
    await db.exec(`insert into closed_file (path, print, because_of, state, about) values
      ('a/1', 'p', gen_random_uuid(), 'suspected', 'child_sexual'), ('a/2', 'q', gen_random_uuid(), 'closed', null)`)
    await apply((name) => name >= FIRST)
    const count = async (table: string) => (await db.query(`select 1 from ${table}`)).rows.length
    expect([await count('safety_check'), await count('closed_file'), await count('admin_case')]).toEqual([9, 2, 0])

    await db.exec('set role anvaya_app')
    await db.exec(`insert into admin_record (by_id, did) values ('${author}', 'came_in')`)
    for (const table of ['admin_case', 'admin_closure', 'admin_session', 'admin_record'])
      await expect(db.query(`select * from ${table}`)).resolves.toBeDefined()
    for (const change of [
      'delete from admin_record',
      `update admin_record set did = 'looked'`,
      'truncate admin_record',
      'alter table admin_record disable trigger all',
      'drop trigger admin_record_stays on admin_record',
      'drop table admin_record',
      `insert into admin_record (by_id, did) values ('${author}', 'came_in') on conflict (id) do update set did = 'looked'`,
    ])
      await expect(db.exec(change), change).rejects.toThrow(/permission denied|must be owner/)
    await db.exec('reset role')
    const { rows } = await db.query(
      `select relname from pg_class where relname like 'admin%' and relkind = 'r' and not relrowsecurity`,
    )
    expect(rows).toEqual([])
  },
  TIME,
)
