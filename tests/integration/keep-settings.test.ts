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

const all = (value: string) => Object.fromEntries(NAMES.map((name) => [name, value]))
/** What is said about a database that doesn't exist, which is looked at only after everything else that is chosen. */
const refusalWith = (keep: Record<string, string>) =>
  start({ ...IN_MEMORY, DATABASE: 'nowhere', ...keep }).then(
    () => 'nothing was refused',
    (error: unknown) => String(error),
  )

it('takes any number of days, never, or nothing chosen, for each of them', async () => {
  // So a wrong one would be named here first.
  expect(await refusalWith({ ...all('365'), KEEP_RECORDS: '0' })).toMatch(/KEEP_RECORDS/)
  for (const value of ['1', '365', 'never', '']) {
    const refusal = await refusalWith(all(value))
    expect(refusal, value).toContain('DATABASE')
    expect(refusal, value).not.toContain('KEEP_')
  }
})

it(
  'starts with them, whichever are chosen together',
  async () => {
    const values = ['1', '365', 'never', '']
    const mixed = Object.fromEntries(NAMES.map((name, at) => [name, values[at % values.length]]))
    await (await start({ ...IN_MEMORY, ...mixed })).close()
  },
  SLOW,
)
