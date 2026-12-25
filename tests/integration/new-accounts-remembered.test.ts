import { createHash } from 'node:crypto'
import { beforeEach, expect, it, vi } from 'vitest'
import { openBrowser } from '../support/browser'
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

it('how many can come from one network is set there too', async () => {
  const local = await start({ ...IN_MEMORY, NEW_ACCOUNTS_NETWORK_MAX: '2' })
  const from = (address: string) => {
    const send = (request: Request) => {
      const { pathname } = new URL(request.url)
      const headers = new Headers(request.headers)
      headers.set('cf-connecting-ip', address)
      return fetch(new Request(local.url() + pathname, new Request(request, { headers })))
    }
    return openBrowser({ send, origin: 'http://localhost:5173' }).call
  }
  for (const name of ['Kamala', 'Meera']) must(await signsUp(from(HOME), name))
  expect(await signsUp(from(HOME), 'Diya')).toEqual(TOO_MANY)
  must(await signsUp(from('198.51.100.8'), 'Diya'))
})

// On our own machine nothing says where anybody is, and nobody else can be there.
it('a machine of our own opens as many as it likes, up to the number for the day', async () => {
  const local = await start(IN_MEMORY)
  for (let n = 0; n <= FROM_ONE_HOME; n += 1) must(await signsUp(local.browser(), `Cousin ${String(n)}`))
})

it.each(
  ['NEW_ACCOUNTS_DAILY_MAX', 'NEW_ACCOUNTS_NETWORK_MAX'].flatMap((name) =>
    ['0', '-1', '7.5', 'many'].map((wrong) => [name, wrong] as const),
  ),
)('refuses to start with a wrong number of new accounts: %s=%s', async (name, wrong) => {
  await expect(start({ ...IN_MEMORY, [name]: wrong })).rejects.toThrow(name)
})
