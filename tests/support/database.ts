import type { PGlite } from '@electric-sql/pglite'

/** A private, in-memory Postgres with every migration applied in order. */
export function createTestDatabase(_migrationsDir?: string): Promise<PGlite> {
  return Promise.reject(new Error('createTestDatabase is not written yet'))
}
