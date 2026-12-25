import { beforeAll, describe, expect, it } from 'vitest'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { emptyDatabase } from '../support/products'

/** What the live app must never touch, by name and with the reason. There is nothing like that yet. */
const NOT_FOR_THE_APP: Record<string, string> = {}
/** What it may add to and read, but never change. The same for whoever owns the database, until they take that away. */
const ONLY_ADDED = ['admin_record']

/** Everything the app's login needs of each. A policy is for exactly that login, and lets in every row. */
const LETS_IN: Record<string, string> = {
  table: `case when relkind in ('r', 'p') then relrowsecurity
    and has_table_privilege('anvaya_app', c.oid, 'select') and has_table_privilege('anvaya_app', c.oid, 'insert')
    and has_table_privilege('anvaya_app', c.oid, 'update') and has_table_privilege('anvaya_app', c.oid, 'delete')
    and (select array_agg(polname::text || polcmd::text || polpermissive::text || pg_get_expr(polqual, polrelid)
                || pg_get_expr(polwithcheck, polrelid) || (polroles = array['anvaya_app'::regrole::oid])::text)
           from pg_policy where polrelid = c.oid) = array['the_app*truetruetruetrue'] end`,
  sequence: `case when relkind = 'S' then
    has_sequence_privilege('anvaya_app', c.oid, 'usage') and has_sequence_privilege('anvaya_app', c.oid, 'select') end`,
}
const MORE_THAN_THAT = `case when relkind in ('r', 'p') then has_table_privilege('anvaya_app', c.oid, 'truncate')
  or has_table_privilege('anvaya_app', c.oid, 'references') or has_table_privilege('anvaya_app', c.oid, 'trigger')
  or pg_get_userbyid(relowner) = 'anvaya_app' when relkind = 'S' then has_sequence_privilege('anvaya_app', c.oid, 'update') end`

let db: DatabasePort
beforeAll(async () => {
  db = await emptyDatabase()
})
const named = async (condition: string) => {
  const found = await db.query<{ name: string }>(
    `select relname::text as name from pg_class c
      where relnamespace = 'public'::regnamespace and relkind not in ('i', 'I', 'c', 't') and ${condition} order by 1`,
  )
  return found.map(({ name }) => name)
}

/** A migration that comes later must let the app in, as 0033 does. Otherwise only the live app would notice. */
describe("what the live app's own login may touch", () => {
  it.each(['table', 'sequence'])('is every %s of ours, or it is on the list with a reason', async (kind) => {
    const shut = await named(
      `(${LETS_IN[kind] ?? ''}) is not true and relkind in (${kind === 'table' ? `'r', 'p'` : `'S'`})`,
    )
    expect(
      shut.filter((name) => !(name in NOT_FOR_THE_APP) && !ONLY_ADDED.includes(name)),
      'let anvaya_app in, as 0033 does',
    ).toEqual([])
  })

  it('is never more than its rows', async () => {
    expect(await named(MORE_THAN_THAT)).toEqual([])
  })

  it('can add to some and never change them', async () => {
    const may = (what: string) => `has_table_privilege('anvaya_app', c.oid, '${what}')`
    expect(await named(`relkind = 'r' and not (${may('update')} or ${may('delete')})`)).toEqual(ONLY_ADDED)
    expect(await named(`relkind = 'r' and relrowsecurity and ${may('select')} and ${may('insert')}`)).toEqual(
      expect.arrayContaining(ONLY_ADDED),
    )
  })

  it('is nothing on the list, and nothing of a new kind goes unnoticed', async () => {
    const open = await named(`has_table_privilege('anvaya_app', c.oid, 'select')`)
    expect(open.filter((name) => name in NOT_FOR_THE_APP)).toEqual([])
    const all = await named('true')
    expect(Object.keys(NOT_FOR_THE_APP).filter((name) => !all.includes(name))).toEqual([])
    expect(await named(`relkind not in ('r', 'p', 'S')`), 'a view or something else: say here who may see it').toEqual(
      [],
    )
  })
})
