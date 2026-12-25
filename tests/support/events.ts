import type { PGlite } from '@electric-sql/pglite'
import { expect } from 'vitest'

type Row = Record<string, unknown>

async function hasTable(db: PGlite, name: string): Promise<void> {
  const { rows } = await db.query<{ found: boolean }>('select to_regclass($1) is not null as found', [`public.${name}`])
  expect(rows, `the table ${name}`).toEqual([{ found: true }])
}

/** Keeps a copy of every event as it was first saved. The backend may delete the ones it has handled. */
export async function watchEvents(db: PGlite): Promise<void> {
  await hasTable(db, 'event')
  await db.exec(`drop schema if exists watching cascade; create schema watching;
    create table watching.event as select * from event where false;
    create function watching.keep() returns trigger language plpgsql as
      $$ begin insert into watching.event select new.*; return new; end $$;
    create or replace trigger watching after insert on event for each row execute function watching.keep()`)
}

/** Everything that was noted to have happened. */
export async function eventsIn(db: PGlite): Promise<Row[]> {
  return (await db.query<Row>('select * from watching.event')).rows
}

/** Notes everything that has happened a second time, as if it were new. Whatever has a default starts over. */
export async function repeatEvents(db: PGlite): Promise<void> {
  const { rows } = await db.query<{ name: string }>(
    `select quote_ident(column_name) as name from information_schema.columns
      where table_schema = 'public' and table_name = 'event' and column_default is null
        and is_identity = 'NO' and data_type not like 'timestamp%'`,
  )
  const columns = rows.map(({ name }) => name).join(', ')
  await db.exec(`insert into event (${columns}) select ${columns} from watching.event on conflict do nothing`)
}

/** Moves every time in these tables back, as if this many hours had passed. */
export async function hoursPass(db: PGlite, hours: number, tables = ['media', 'event']): Promise<void> {
  for (const table of tables) {
    await hasTable(db, table)
    const { rows } = await db.query<{ name: string }>(
      `select quote_ident(column_name) as name from information_schema.columns
        where table_schema = 'public' and table_name = $1 and data_type like 'timestamp%'`,
      [table],
    )
    const earlier = rows.map(({ name }) => `${name} = ${name} - interval '${String(hours)} hours'`).join(', ')
    if (earlier !== '') await db.exec(`update ${table} set ${earlier}`)
  }
}

/** Runs something while no event can be saved. */
export async function whileEventsFail(db: PGlite, work: () => Promise<void>): Promise<void> {
  await hasTable(db, 'event')
  await db.exec(`create function no_events() returns trigger language plpgsql as $$ begin raise exception 'full'; end $$;
    create trigger no_events before insert on event for each row execute function no_events()`)
  try {
    await work()
  } finally {
    await db.exec('drop function no_events() cascade')
  }
}
