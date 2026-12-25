import { defineConfig } from 'vitest/config'

/** What only a real browser can show. Needs Chrome (CHROME says where), so `npm test` leaves it out. */
export default defineConfig({
  test: {
    name: 'browser',
    include: ['tests/browser/**/*.test.ts'],
    globalSetup: ['tests/support/prepare-database.ts'],
    testTimeout: 60_000,
  },
})
