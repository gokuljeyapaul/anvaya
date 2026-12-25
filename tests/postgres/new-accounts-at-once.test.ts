import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { DOORS, FROM_ONE_HOME, moveIn, signsUp, TOO_MANY } from '../support/new-accounts'
import { arjunStartsACircle, must } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
/** One person can send 30 invitations a day, and here one of them sends all. */
const ROUNDS = 5
const AT_ONCE = 6
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle, guess cascade')
  outside = createOutside(database())
})
/** Two that wait for each other are ended by Postgres, and that is reported here. */
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})
const people = async () => (await database().pool.query('select 1 from person where login_id is not null')).rows.length
const times = <T>(count: number, work: (n: number) => T) => Array.from({ length: count }, (_, n) => work(n))

/** Every one was refused as it should be, or is in. How many are in. */
function howManyAreIn(all: Result<unknown>[]): number {
  const refused = all.filter(({ ok }) => !ok)
  expect(refused).toEqual(refused.map(() => TOO_MANY))
  return all.length - refused.length
}

describe('the last place', () => {
  const servers = (limits = {}) => [outside.startServer(limits), outside.startServer(limits)]
  const at = (all: Server[], n: number) => {
    const server = all[n % all.length]
    if (!server) throw new Error('No server was started')
    return server
  }
  const home = (round: number) => `198.51.100.${String(round + 1)}`

  it.each([...DOORS, ['one way or another', null] as const])(
    'of one home goes to one person, when several open an account %s',
    async (_how, opens) => {
      const all = servers({ newAccountsDailyMax: 10_000 })
      const inviter = await arjunStartsACircle(at(all, 0))
      for (let round = 0; round < ROUNDS; round += 1) {
        await moveIn(at(all, round), home(round), FROM_ONE_HOME - 1, `Cousin ${String(round)}`)
        const before = await people()
        const done = await Promise.all(
          times(AT_ONCE, (n) => {
            const door = opens ?? DOORS[n % DOORS.length]?.[1]
            if (!door) throw new Error('There is no such door')
            return door(at(all, n).browser(undefined, home(round)), `Guest ${String(round)} ${String(n)}`, inviter)
          }),
        )
        expect(howManyAreIn(done)).toBe(1)
        expect(await people()).toBe(before + 1)
      }
    },
    60_000,
  )

  it('in all of Anvaya goes to one person, wherever they are, and no login is left of the others', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      // Their names are still being looked at.
      await outside.settle()
      await database().pool.query('truncate person, circle, guess cascade')
      const all = servers({ newAccountsDailyMax: 3 })
      const names = times(AT_ONCE, (n) => `Guest ${String(round)} ${String(n)}`)
      await moveIn(at(all, round), home(round), 2, `Cousin ${String(round)}`)
      const done = await Promise.all(names.map((name, n) => signsUp(at(all, n).browser(), name)))
      expect(howManyAreIn(done)).toBe(1)
      expect(await people()).toBe(3)

      // Whoever was refused can open one another day. A login left behind would be in the way.
      await outside.settle()
      await database().pool.query('truncate guess')
      const later = names.filter((_, n) => !done[n]?.ok)
      for (const name of later.slice(0, 3)) must(await signsUp(at(all, 0).browser(), name))
    }
  }, 60_000)
})
