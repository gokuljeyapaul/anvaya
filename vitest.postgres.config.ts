import { defineConfig } from 'vitest/config'

/** What only a real Postgres can show: two changes at the same moment. Needs POSTGRES_URL, so `npm test` leaves it out. */
export default defineConfig({
  test: { name: 'postgres', include: ['tests/postgres/**/*.test.ts'], testTimeout: 60_000 },
})
