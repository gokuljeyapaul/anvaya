/**
 * Every row of every table, before and after the new migrations.
 *
 * @typedef {{ key: string[], columns: string[], rows: Record<string, unknown>[] }} Table
 * @typedef {Record<string, Table>} Everything
 */

/** All of it, from a database that nobody else is using. @param {(sql: string) => Promise<any[]>} query @returns {Promise<Everything>} */
export async function readEverything(query) {
  const columns = await query(`select c.table_name as "table", c.column_name as "column"
    from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE' order by c.table_name, c.ordinal_position`)
  const keys = await query(`select cl.relname as "table", a.attname as "column"
    from pg_index i join pg_class cl on cl.oid = i.indrelid join pg_namespace n on n.oid = cl.relnamespace
    join pg_attribute a on a.attrelid = cl.oid and a.attnum = any(i.indkey)
    where i.indisprimary and n.nspname = 'public'`)
  /** @type {Everything} */
  const all = {}
  for (const table of new Set(columns.map((one) => one.table))) {
    const of = (/** @type {any[]} */ list) => list.filter((one) => one.table === table).map(({ column }) => column)
    // As text, so that a date or a list is compared by what it says.
    const said = of(columns).map((column) => `${quoted(column)}::text as ${quoted(column)}`)
    const rows = await query(`select ${said.join(', ')} from ${quoted(table)}`)
    all[table] = { key: of(keys), columns: of(columns), rows }
  }
  return all
}

/** @param {string} name */
const quoted = (name) => `"${name.replaceAll('"', '""')}"`

/**
 * @param {Everything} before
 * @param {Everything} after
 * @param {string[]} onPurpose `table` or `table.column` that a new migration says it removes
 * @returns {{ lost: string[], changed: string[], rows: number }}
 */
export function whatIsLost(before, after, onPurpose = []) {
  /** @type {string[]} */
  const [lost, changed] = [[], []]
  let count = 0
  for (const [name, table] of Object.entries(before)) {
    const now = after[name]
    count += table.rows.length
    if (onPurpose.includes(name)) continue
    if (!now) {
      lost.push(`The table ${name} is gone`)
      continue
    }
    const stays = table.columns.filter((column) => !onPurpose.includes(`${name}.${column}`))
    const gone = stays.filter((column) => !now.columns.includes(column))
    lost.push(...gone.map((column) => `The column ${name}.${column} is gone`))
    const kept = stays.filter((column) => now.columns.includes(column))
    const found = compareRows(name, table, now, kept)
    lost.push(...found.lost)
    changed.push(...found.changed)
  }
  return { lost, changed, rows: count }
}

/** @param {string} name @param {Table} was @param {Table} is @param {string[]} columns that both have */
function compareRows(name, was, is, columns) {
  const key = was.key.length > 0 && was.key.every((column) => columns.includes(column)) ? was.key : columns
  const idOf = (/** @type {Record<string, unknown>} */ row) => JSON.stringify(key.map((column) => row[column]))
  const now = new Map(is.rows.map((row) => [idOf(row), row]))
  let missing = Math.max(0, was.rows.length - is.rows.length)
  /** @type {Map<string, number>} */
  const [emptied, others] = [new Map(), new Map()]
  let notFound = 0
  for (const row of was.rows) {
    const same = now.get(idOf(row))
    if (!same) {
      notFound += 1
      continue
    }
    for (const column of columns.filter((one) => row[one] !== null && same[one] !== row[one])) {
      const counts = same[column] === null ? emptied : others
      counts.set(column, (counts.get(column) ?? 0) + 1)
    }
  }
  missing = Math.max(missing, notFound)
  return {
    lost: [
      ...(missing > 0 ? [`${missing} of ${was.rows.length} rows of ${name} are gone`] : []),
      ...[...emptied].map(([column, many]) => `${name}.${column} was emptied in ${many} rows`),
    ],
    changed: [...others].map(([column, many]) => `${name}.${column} says something else in ${many} rows`),
  }
}

/** What new migrations say they remove, in a line "-- gone on purpose: table.column". @param {string[]} migrations */
export const goneOnPurpose = (migrations) =>
  migrations.flatMap((sql) =>
    [...sql.matchAll(/^-- gone on purpose: ([a-z0-9_]+(?:\.[a-z0-9_]+)?)\s*$/gm)].map(([, what]) => String(what)),
  )
