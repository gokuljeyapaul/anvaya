import type { DatabasePort } from '../../integrations/ports'
import { PlainError } from '../plain-error'

/** What a database is for. `families` is for good: from then on nothing here is ever emptied. */
export type Purpose = 'testing' | 'live' | 'families'

/** The same as in integrations/migrations: whatever changes what isn't a table of ours waits for its turn. */
const ONE_AT_A_TIME = 'select pg_advisory_xact_lock(6283185307)'

/**
 * Kept beside the note of which migrations ran, where the running app's own login can't reach. The database itself
 * refuses to change it back.
 */
const TABLE = `
  create schema if not exists building;
  create table building.purpose (
    one boolean primary key default true check (one),
    what text not null check (what in ('testing', 'live', 'families')),
    since timestamptz not null default now()
  );
  create or replace function building.keep_purpose() returns trigger language plpgsql as $$ begin
    if tg_op = 'UPDATE' and old.what = 'live' and new.what = 'families' then return new; end if;
    raise exception 'what a database is for is never changed';
  end $$;
  create trigger keep_purpose before update or delete on building.purpose
    for each row execute function building.keep_purpose();
  create trigger keep_purpose_whole before truncate on building.purpose
    for each statement execute function building.keep_purpose()`

/** Null when nobody ever said. Fails when somebody did, and it can't be read. */
export async function purposeOf(db: DatabasePort): Promise<Purpose | null> {
  const [table] = await db.query<{ isThere: boolean }>(
    `select to_regclass('building.purpose') is not null as "isThere"`,
  )
  if (!table?.isThere) return null
  const [mark] = await db.query<{ what: Purpose }>('select what from building.purpose')
  if (!mark) throw new PlainError('The mark that says what this database is for was damaged. So nothing was touched.')
  return mark.what
}

export const markAs = (db: DatabasePort, wanted: Purpose) =>
  db.transaction(async (tx) => {
    await tx.query(ONE_AT_A_TIME)
    const now = await purposeOf(tx)
    if (now === wanted || (now === 'families' && wanted === 'live')) return
    if ((now === 'testing') !== (wanted === 'testing') && now !== null) throw notFor(now)
    if (now === null) {
      await tx.query(TABLE)
      await tx.query('insert into building.purpose (what) values ($1)', [wanted])
    } else await tx.query('update building.purpose set what = $1', [wanted])
  })

/** Why somebody who came for another place has to go. */
export const notFor = (purpose: Purpose | null): PlainError =>
  new PlainError(
    purpose === null
      ? "This database isn't marked as the place for testing. So nothing was touched."
      : purpose === 'testing'
        ? 'This database is for testing, so the wrong one is saved here. Nothing was touched.'
        : 'This database belongs to the live app, so the wrong one is saved here. Nothing was touched.',
  )

/** Where the storage says it too, for the day an old copy of the database is put back. */
export const FAMILIES = 'about/families'
