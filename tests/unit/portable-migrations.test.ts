import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { notPortable } from '../support/portable'

const migrations = new URL('../../db/migrations/', import.meta.url)

describe('migrations run on any Postgres', () => {
  it('all of ours do', async () => {
    const files = (await readdir(migrations)).filter((name) => name.endsWith('.sql'))
    const found = await Promise.all(
      files.map(async (name) => [name, notPortable(await readFile(new URL(name, migrations), 'utf8'))] as const),
    )
    expect(files.length).toBeGreaterThan(0)
    expect(found.filter(([, problems]) => problems.length > 0)).toEqual([])
  })

  it.each([
    'create extension pgcrypto;',
    'CREATE  EXTENSION\n if not exists "uuid-ossp";',
    'create table person (login_id uuid references auth.users (id));',
    'select * from "storage"."objects";',
    'create schema if not exists extensions;',
    'set search_path = public, extensions;',
    'grant select on person to anon;',
    'alter table person owner to service_role;',
    'create policy mine on person for select to authenticated using (true);',
    'create policy mine on person using (login_id = auth.uid());',
    "select cron.schedule('nightly', '0 0 * * *', 'select 1');",
    "do $$ begin execute 'create extension pg_net'; end $$;",
    "select '--'; create extension citext;",
    "select net.http_post('https://example.com');",
  ])('catches %j', (sql) => {
    expect(notPortable(sql)).not.toEqual([])
  })

  it.each([
    '-- Never auth.uid(): that is only on Supabase.\nselect 1;',
    '/* create extension /* nested */ pg_cron */ select 1;',
    'create policy mine on person using (id = person_now());',
    'create table author (id int); select author.id from author;',
    'create table oauth (storage_path text, extensions int);',
  ])('allows %j', (sql) => {
    expect(notPortable(sql)).toEqual([])
  })
})
