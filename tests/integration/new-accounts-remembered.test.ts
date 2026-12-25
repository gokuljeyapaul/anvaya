import { createHash } from 'node:crypto'
import { beforeEach, expect, it, vi } from 'vitest'
import { daysPassIn, everythingAndTries } from '../support/housekeeping'
import { startsLocally, watchTerminal } from '../support/local'
import { FROM_ONE_HOME, moveIn, signsUp, TOO_MANY } from '../support/new-accounts'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

const HOME = '198.51.100.7'
const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const start = startsLocally()
beforeEach(() => {
  watchTerminal()
})

/** A home that has opened all it can today. */
async function fullHome(): Promise<World> {
  const world = await createWorld()
  await moveIn(world, HOME, FROM_ONE_HOME)
  expect(await signsUp(world.browser(undefined, HOME), 'Diya')).toEqual(TOO_MANY)
  return world
}

it('where new accounts come from is kept nowhere, not even as something that could be worked out', async () => {
  const kept = JSON.stringify(await everythingAndTries(await fullHome()))
  const hashes = (['md5', 'sha1', 'sha256'] as const).flatMap((kind) =>
    (['hex', 'base64', 'base64url'] as const).map((way) => createHash(kind).update(HOME).digest(way)),
  )
  for (const word of [HOME, ...hashes]) expect(kept).not.toContain(word)
})

it('the count goes when wrong tries go', async () => {
  const world = await fullHome()
  await world.browser(undefined, HOME)('signIn', { email: 'nobody@example.com', password: 'wrong-guess' })
  const tries = async () => (await everythingAndTries(world)).guess
  expect((await tries())?.length).toBeGreaterThan(0)
  await daysPassIn(world.db, 100)
  await world.cleanUp()
  expect(await tries()).toEqual([])
})

it('how many there can be in a day is set where the backend starts', async () => {
  const local = await start({ ...IN_MEMORY, NEW_ACCOUNTS_DAILY_MAX: '2' })
  for (const name of ['Kamala', 'Meera']) must(await signsUp(local.browser(), name))
  expect(await signsUp(local.browser(), 'Diya')).toEqual(TOO_MANY)
})

// On our own machine nothing says where anybody is, and nobody else can be there.
it('a machine of our own opens as many as it likes, up to the number for the day', async () => {
  const local = await start(IN_MEMORY)
  for (let n = 0; n <= FROM_ONE_HOME; n += 1) must(await signsUp(local.browser(), `Cousin ${String(n)}`))
})

it.each(['0', '-1', '7.5', 'many'])('refuses to start with a wrong number of new accounts: %s', async (wrong) => {
  await expect(start({ ...IN_MEMORY, NEW_ACCOUNTS_DAILY_MAX: wrong })).rejects.toThrow('NEW_ACCOUNTS_DAILY_MAX')
})
