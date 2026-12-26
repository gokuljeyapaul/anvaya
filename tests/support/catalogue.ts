import type { PGlite } from '@electric-sql/pglite'

/** Everything that Postgres knows of our tables, one line each. The order of columns changes nothing, so it isn't there. */
const LINES = `
  with ours as (
    select oid, relname, relkind, relrowsecurity, relforcerowsecurity, relacl from pg_class
     where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'S', 'v', 'm'))
  select format('%s %s, row security %s %s', relkind, relname, relrowsecurity, relforcerowsecurity) as line from ours
  union all
  select format('column %s.%s %s, not null %s, generated %s %s, default %s', relname, attname, format_type(atttypid, atttypmod),
                attnotnull, attgenerated, attidentity, pg_get_expr(adbin, adrelid))
    from ours join pg_attribute on attrelid = ours.oid and attnum > 0 and not attisdropped
    left join pg_attrdef on adrelid = attrelid and adnum = attnum where relkind <> 'S'
  union all
  select format('index %s', indexdef) from pg_indexes where schemaname = 'public'
  union all
  select format('constraint %s.%s %s', relname, conname, pg_get_constraintdef(pg_constraint.oid))
    from pg_constraint join ours on ours.oid = conrelid
  union all
  select format('policy %s.%s %s %s %s using %s check %s', tablename, policyname, permissive, cmd, roles, qual, with_check)
    from pg_policies where schemaname = 'public'
  union all
  select format('grant on %s: %s to %s', relname, privilege_type, grantee::regrole) from ours, aclexplode(relacl)
  union all
  select format('grant on %s.%s: %s to %s', relname, attname, privilege_type, grantee::regrole)
    from ours join pg_attribute on attrelid = ours.oid, aclexplode(attacl)
  union all
  select format('trigger %s', pg_get_triggerdef(pg_trigger.oid)) from pg_trigger join ours on ours.oid = tgrelid where not tgisinternal
  union all
  select format('function %s to %s', pg_get_functiondef(oid), proacl) from pg_proc
   where pronamespace = 'public'::regnamespace and prokind = 'f'`

export async function catalogueOf(db: PGlite): Promise<string[]> {
  const { rows } = await db.query<{ line: string }>(LINES)
  return rows.map(({ line }) => line).toSorted()
}
