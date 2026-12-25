import type { Pool } from 'pg'

/** What a test wrote straight into the database was looked at, or nobody but its author could see it. */
export async function allFoundFine(pool: Pool): Promise<void> {
  for (const [table, author] of [
    ['post', 'author_id'],
    ['turn', 'author_id'],
    ['memory', 'owner_id'],
  ] as const) {
    await pool.query(
      `insert into safety_check (${table}_id, author_id, content, status) select id, ${author}, '', 'fine' from ${table}
        on conflict do nothing`,
    )
  }
}
