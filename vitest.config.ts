import { defineConfig } from 'vitest/config'

const suite = (name: string) => ({ extends: true as const, test: { name, include: [`tests/${name}/**/*.test.ts`] } })

export default defineConfig({
  test: {
    globalSetup: ['tests/support/prepare-database.ts'],
    projects: ['unit', 'integration', 'behaviour', 'smoke', 'journeys'].map(suite),
  },
})
