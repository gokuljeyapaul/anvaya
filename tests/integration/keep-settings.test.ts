import { beforeEach, expect, it } from 'vitest'
import { KEPT } from '../support/housekeeping'
import { startsLocally, watchTerminal } from '../support/local'

const SLOW = 30_000
const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const start = startsLocally()
beforeEach(() => {
  watchTerminal()
})
const NAMES = Object.values(KEPT).map(([name]) => name)

it.each([
  ...NAMES.map((name): [string, string] => [name, '0']),
  ['KEEP_RECORDS', '-1'],
  ['KEEP_RECORDS', '1.5'],
  ['KEEP_RECORDS', '30 days'],
  ['KEEP_RECORDS', 'Never'],
  ['KEEP_RECORDS', 'forever'],
  ['KEEP_RECORDS', '1e3'],
  ['KEEP_RECORDS', '99999999999999999999'],
  ['KEEP_QUIET_CIRCLES', ' '],
])(
  'refuses to start with %s=%s, and says which it is',
  async (name, wrong) => {
    await expect(start({ ...IN_MEMORY, [name]: wrong })).rejects.toThrow(name)
  },
  SLOW,
)

it(
  'starts with any number of days, never, or nothing chosen',
  async () => {
    const all = (value: string) => Object.fromEntries(NAMES.map((name) => [name, value]))
    for (const value of ['1', '365', 'never', '']) await (await start({ ...IN_MEMORY, ...all(value) })).close()
  },
  SLOW,
)
