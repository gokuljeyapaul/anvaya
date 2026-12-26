import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { goneOnPurpose, readEverything, whatIsLost } from '../../scripts/release/kept.js'

const SLOW = 60_000

describe('what a family has, after new migrations', () => {
  const db = new PGlite()
  const query = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows

  beforeAll(() => db.waitReady, SLOW)
  afterAll(() => db.close())
  beforeEach(async () => {
    await db.exec(`drop schema public cascade; create schema public;
      create table person (id int primary key, name text not null, city text, born date);
      create table saw (person int, thing int, at timestamptz default now(), primary key (person, thing));
      insert into person values (1, 'Meera', 'Pune', '1990-01-02'), (2, 'Paati', null, null);
      insert into saw values (1, 7), (2, 7)`)
  })

  async function lostAfter(migration: string, onPurpose: string[] = []) {
    const before = await readEverything(query)
    await db.exec(migration)
    return whatIsLost(before, await readEverything(query), onPurpose)
  }

  it.each([
    'alter table person add column phone text',
    "alter table person add column mood text not null default 'gentle'; create table later (id int)",
    "update person set city = 'Madurai' where city is null",
    'alter table person alter column city type varchar(100)',
    "insert into person values (3, 'Kabir')",
  ])('is all there: %s', async (migration) => {
    expect(await lostAfter(migration)).toEqual({ lost: [], changed: [], rows: 4 })
  })

  it.each([
    ['drop table saw', 'The table saw is gone'],
    ['alter table person drop column city', 'The column person.city is gone'],
    ['alter table person rename column city to town', 'The column person.city is gone'],
    ['delete from saw where person = 2', '1 of 2 rows of saw are gone'],
    ['update person set city = null', 'person.city was emptied in 1 rows'],
    ['delete from saw; insert into saw values (8, 8), (9, 9)', '2 of 2 rows of saw are gone'],
  ])('is noticed when it goes: %s', async (migration, said) => {
    expect((await lostAfter(migration)).lost).toEqual([said])
  })

  it('is told when it only says something else', async () => {
    const { lost, changed } = await lostAfter(`update person set name = upper(name)`)
    expect([lost, changed]).toEqual([[], ['person.name says something else in 2 rows']])
  })

  it('may go when a migration says so, and only that', async () => {
    const said = goneOnPurpose(['-- gone on purpose: person.city\nalter table person drop column city;'])
    expect(said).toEqual(['person.city'])
    expect((await lostAfter('alter table person drop column city, drop column born', said)).lost).toEqual([
      'The column person.born is gone',
    ])
    expect(goneOnPurpose([`select 'x'; -- gone on purpose: person`])).toEqual([])
  })
})
