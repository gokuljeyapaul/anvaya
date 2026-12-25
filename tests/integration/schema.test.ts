import { readFile } from 'node:fs/promises'
import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { IDS } from '../support/api'
import { createTestDatabase } from '../support/database'

describe('database', () => {
  let db: PGlite

  beforeAll(async () => {
    db = await createTestDatabase()
  })

  it('has exactly the tables SPEC.md lists', async () => {
    const spec = await readFile(new URL('../../SPEC.md', import.meta.url), 'utf8')
    const section = /## Data\n([\s\S]*?)\n## /.exec(spec)?.[1] ?? ''
    const listed = [...section.matchAll(/^\| \w+ +\| ([^|]+)\|$/gm)]
      .flatMap((row) => (row[1] ?? '').replaceAll(/\(.*?\)/g, '').split(','))
      .map((name) => name.trim())
      .filter((name) => name !== 'Tables')
    const { rows } = await db.query<{ name: string }>(
      `select tablename as name from pg_tables where schemaname = 'public'`,
    )

    expect(rows.map((row) => row.name).toSorted()).toEqual(listed.toSorted())
  })

  it('knows two roles, core and member', async () => {
    const { rows } = await db.query<{ rule: string }>(
      `select pg_get_constraintdef(oid) as rule from pg_constraint where conname = 'circle_member_role_check'`,
    )
    expect([...(rows[0]?.rule ?? '').matchAll(/'(\w+)'/g)].map((match) => match[1]).toSorted()).toEqual([
      'core',
      'member',
    ])
  })

  it('locks every table against direct access from a browser', async () => {
    const { rows } = await db.query(`select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)
    expect(rows).toEqual([])
  })

  describe('with one story told', () => {
    beforeEach(async () => {
      await db.exec(`
        truncate person, circle cascade;
        insert into person (id, name, language) values ('${IDS.arjun}', 'Arjun', 'en-IN'), ('${IDS.appa}', 'Raman', 'ta-IN');
        insert into circle (id, name) values ('${IDS.circle}', 'Raman family');
        insert into circle_member (circle_id, person_id, role) values
          ('${IDS.circle}', '${IDS.arjun}', 'member'), ('${IDS.circle}', '${IDS.appa}', 'member');
        insert into thread (id, circle_id, asked_by, teller_id) values ('${IDS.thread}', '${IDS.circle}', '${IDS.arjun}', '${IDS.appa}');
        insert into turn (id, thread_id, author_id, kind, audio_path) values ('${IDS.turn}', '${IDS.thread}', '${IDS.appa}', 'story', 'a/b');
      `)
    })

    it('deletes everything made from a story along with it', async () => {
      await db.exec(`
        with kept as (insert into kept_word (turn_id, word, text, start_ms, end_ms) values ('${IDS.turn}', 0, 'பல்', 0, 400)
          returning id)
          insert into word_keeper (word_id, person_id) select id, '${IDS.arjun}' from kept;
        insert into job (turn_id, kind) values ('${IDS.turn}', 'transcribe');
        insert into derived (turn_id, kind, content) values ('${IDS.turn}', 'transcript', '{}');
        delete from turn;`)
      const { rows } = await db.query(`select
        (select count(*)::int from kept_word) as words, (select count(*)::int from word_keeper) as keepers, (select count(*)::int from job) as jobs, (select count(*)::int from derived) as derived`)
      expect(rows).toEqual([{ words: 0, keepers: 0, jobs: 0, derived: 0 }])
    })

    it('refuses to change an original recording', async () => {
      await expect(db.exec(`update turn set audio_path = 'other'`)).rejects.toThrow('never changed')
    })

    it('refuses a question to someone outside the circle', async () => {
      const outsider = '00000000-0000-4000-8000-000000000099'
      await db.exec(`insert into person (id, name, language) values ('${outsider}', 'Stranger', 'en-IN')`)
      await expect(
        db.exec(
          `insert into thread (circle_id, asked_by, teller_id) values ('${IDS.circle}', '${IDS.arjun}', '${outsider}')`,
        ),
      ).rejects.toThrow('foreign key')
    })

    it('refuses a link token that is not a hash', async () => {
      await expect(
        db.exec(
          `insert into link (thread_id, person_id, token_hash, expires_at) values ('${IDS.thread}', '${IDS.appa}', 'plain', now())`,
        ),
      ).rejects.toThrow('token_hash')
    })

    it('refuses an empty turn', async () => {
      await expect(
        db.exec(`insert into turn (thread_id, author_id, kind) values ('${IDS.thread}', '${IDS.arjun}', 'reply')`),
      ).rejects.toThrow('turn_says_something')
    })
  })
})
