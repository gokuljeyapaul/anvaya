import { configDefaults, defineConfig } from 'vitest/config'

const suite = (name: string) => ({ extends: true as const, test: { name, include: [`tests/${name}/**/*.test.ts`] } })

export default defineConfig({
  test: {
    globalSetup: ['tests/support/prepare-database.ts'],
    // These files change behaviour without being imported, so they rerun everything.
    forceRerunTriggers: [
      ...configDefaults.forceRerunTriggers,
      '**/db/migrations/**',
      '**/SPEC.md',
      '**/package-lock.json',
      '**/tsconfig.json',
    ],
    projects: ['unit', 'integration', 'behaviour', 'smoke', 'journeys'].map(suite),
  },
})
