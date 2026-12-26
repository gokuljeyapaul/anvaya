import { defineConfig } from 'vitest/config'

const suite = (name: string) => ({ extends: true as const, test: { name, include: [`tests/${name}/**/*.test.ts`] } })

export default defineConfig({
  test: {
    // Several need over 4 seconds on GitHub's machines, which are not all equally fast.
    testTimeout: 15_000,
    globalSetup: ['tests/support/prepare-database.ts'],
    projects: ['unit', 'integration', 'behaviour', 'smoke', 'journeys'].map(suite),
  },
})
