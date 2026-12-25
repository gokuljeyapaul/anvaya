import type { Pool } from 'pg'

/** What a test wrote straight into the database was looked at, or nobody but its author could see it. */
export async function allFoundFine(pool: Pool): Promise<void> {
  for (const [table, author] of [
    ['post', 'author_id'],
    ['turn', 'author_id'],
    ['memory', 'owner_id'],
    ['invitation', 'invited_by'],
  ] as const) {
    await pool.query(
      `insert into safety_check (${table}_id, author_id, content, status, opened_at)
       select id, ${author}, '', 'fine', now() from ${table}
        where not exists (select 1 from safety_check where safety_check.${table}_id = ${table}.id)
        for key share skip locked
       on conflict do nothing`,
    )
  }
}
