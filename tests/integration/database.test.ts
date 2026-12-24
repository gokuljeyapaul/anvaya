import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase } from '../support/database'

describe('test database', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'anvaya-migrations-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true })
  })

  it('applies migrations in number order', async () => {
    await writeFile(join(dir, '0002_add_name.sql'), 'alter table person add column name text;')
    await writeFile(join(dir, '0001_person.sql'), 'create table person (id int primary key);')

    const db = await createTestDatabase(dir)
    await db.query('insert into person (id, name) values ($1, $2)', [1, 'Appa'])

    const { rows } = await db.query('select name from person')
    expect(rows).toEqual([{ name: 'Appa' }])
    await db.close()
  })

  it('names the migration that failed', async () => {
    await writeFile(join(dir, '0001_broken.sql'), 'create tabel person ();')

    await expect(createTestDatabase(dir)).rejects.toThrow('0001_broken.sql')
  })

  it('refuses two migrations with the same number', async () => {
    await writeFile(join(dir, '0001_a.sql'), 'select 1;')
    await writeFile(join(dir, '0001_b.sql'), 'select 1;')

    await expect(createTestDatabase(dir)).rejects.toThrow('0001')
  })
})
