import { expect, it } from 'vitest'
import { deploysWorkers } from '../support/worker'

const deploy = deploysWorkers()
/** Hyperdrive's free plan allows this many statements a day, and counts `begin` and `commit` too, for all we know. */
const A_DAY = 100_000
const MINUTES = 24 * 60

it('looking every minute whether there is anything to do leaves four fifths of the free day to people', async () => {
  const worker = await deploy()
  const before = worker.pooler.queries.length
  await worker.tick()
  await worker.settle()
  const asked = worker.pooler.queries.slice(before)
  expect(asked.length).toBeGreaterThan(0)
  expect(asked.length * MINUTES, asked.join('\n')).toBeLessThanOrEqual(A_DAY / 5)
})
