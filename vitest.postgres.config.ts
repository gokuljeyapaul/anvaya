import { defineConfig } from 'vitest/config'
import { BaseSequencer } from 'vitest/node'
import type { TestSpecification } from 'vitest/node'
import { partsOf } from './tests/support/parts'

/** `--shard` on its own deals the files out by a fingerprint of their name, and the three longest came together. */
class ByLength extends BaseSequencer {
  override shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard ?? { index: 1, count: 1 }
    const mine = partsOf(
      files.map(({ moduleId }) => moduleId),
      count,
    )[index - 1]
    return Promise.resolve(files.filter(({ moduleId }) => mine?.includes(moduleId)))
  }
}

/** What only a real Postgres can show: two changes at the same moment. Needs POSTGRES_URL, so `npm test` leaves it out. */
export default defineConfig({
  test: {
    name: 'postgres',
    include: ['tests/postgres/**/*.test.ts'],
    testTimeout: 60_000,
    sequence: { sequencer: ByLength },
  },
})
