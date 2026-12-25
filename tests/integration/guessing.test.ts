import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { invitationFor, invite, newPerson, PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { daysPassIn, everythingAndTries } from '../support/housekeeping'
import { arjunAsksAppa, arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'
import { declines, joins, seesInvitation } from '../support/invitations'

vi.setConfig({ testTimeout: 30_000 })

const MEERA = { email: 'meera@example.com', password: PASSWORD }
const TOO_MANY = { ok: false, error: 'too_many_tries' }
const WRONG = { ok: false, error: 'wrong_credentials' }
/** More than any person needs, and far fewer than a guesser wants. */
const PLENTY = 100
const address = (n: number) => `198.51.${String(n >> 8)}.${String(n & 255)}`
const token = (n: number) => String(n).padStart(64, 'a')

/** Tries until it is told to stop. How many tries it got. */
async function triesBeforeStop(attempt: (n: number) => Promise<unknown>, most = PLENTY): Promise<number> {
  for (let n = 0; n < most; n += 1) {
    if (JSON.stringify(await attempt(n)).includes('too_many_tries')) return n
  }
  return Infinity
}
const guess = (world: World, n: number, from: string, email = MEERA.email) =>
  world.browser(undefined, from)('signIn', { email, password: `wrong-guess-${String(n)}` })

async function meeraLivesHere() {
  const world = await createWorld()
  const { call } = await newPerson(world, 'Meera')
  return { world, meera: call }
}

describe('guessing a password', () => {
  it('stops after a few tries, even with the right one, and starts again another day', async () => {
    const { world, meera } = await meeraLivesHere()
    const tries = await triesBeforeStop((n) => guess(world, n, address(1)))
    // A person may well be wrong four times.
    expect(tries).toBeGreaterThanOrEqual(5)
    expect(tries).toBeLessThanOrEqual(20)
    expect(await world.browser(undefined, address(1))('signIn', MEERA)).toEqual(TOO_MANY)
    // Whoever is signed in already notices nothing.
    must(await atHome(meera))

    await daysPassIn(world.db, 1)
    must(await world.browser(undefined, address(1))('signIn', MEERA))
    expect(world.problems).toEqual([])
  })

  it('stops for one account wherever the tries come from', async () => {
    const { world } = await meeraLivesHere()
    expect(await triesBeforeStop((n) => guess(world, n, address(n)))).toBeLessThanOrEqual(PLENTY)
    // Written another way, it is the same account.
    expect(await guess(world, 0, address(900), 'MEERA@Example.com')).toEqual(TOO_MANY)
  })

  it('stops for one address whichever accounts it tries, and holds up nobody elsewhere', async () => {
    const { world } = await meeraLivesHere()
    const spread = (n: number) => guess(world, n, address(1), `someone-${String(n)}@example.com`)
    expect(await triesBeforeStop(spread)).toBeLessThanOrEqual(PLENTY)
    must(await world.browser(undefined, address(2))('signIn', MEERA))
  })

  it('says the same whether or not there is such an account', async () => {
    const { world } = await meeraLivesHere()
    const answersFor = async (email: string, from: number) => {
      const said: string[] = []
      for (let n = 0; n < 25; n += 1) said.push(JSON.stringify(await guess(world, n, address(from), email)))
      return said
    }
    expect(await answersFor(MEERA.email, 1)).toEqual(await answersFor('nobody@example.com', 2))
  })

  it('does not get further by asking everything at once', async () => {
    const { world } = await meeraLivesHere()
    const checked = vi.spyOn(world.signIn, 'signIn')
    await Promise.all(Array.from({ length: 60 }, (_, n) => guess(world, n, address(1))))
    expect(checked.mock.calls.length).toBeLessThanOrEqual(20)
  })

  it('does not get further by saying it comes from somewhere else', async () => {
    const { world } = await meeraLivesHere()
    const attempt = async (n: number) => {
      const from = { 'cf-connecting-ip': address(1), 'x-forwarded-for': address(n + 9), 'x-real-ip': address(n + 9) }
      const body = JSON.stringify({ email: `someone-${String(n)}@example.com`, password: 'wrong-guess' })
      return (await world.send('POST', '/sessions', { ...from, 'content-type': 'application/json' }, body)).text()
    }
    expect(await triesBeforeStop(attempt)).toBeLessThanOrEqual(PLENTY)
  })

  it('counts a whole home on the newer internet as one address', async () => {
    const { world } = await meeraLivesHere()
    // Anybody with one line has millions of these to choose from.
    const next = (n: number) => `2001:db8:12:34:${n.toString(16)}:${(n * 7).toString(16)}::1`
    const spread = (n: number) => guess(world, n, next(n), `someone-${String(n)}@example.com`)
    expect(await triesBeforeStop(spread)).toBeLessThanOrEqual(PLENTY)
    expect(await guess(world, 0, '2001:db8:12:35::1')).toEqual(WRONG)
  })

  it('is stopped as well for somebody holding a phone that is signed in', async () => {
    const { world, meera } = await meeraLivesHere()
    const close = (n: number) => closeAccount(meera, { password: `wrong-guess-${String(n)}` })
    expect(await triesBeforeStop(close)).toBeLessThanOrEqual(20)
    expect(await closeAccount(meera, { password: PASSWORD })).toEqual(TOO_MANY)
    expect(world.problems).toEqual([])
  })
})

it('a whole family behind one address can sign in, ask and answer all day', async () => {
  const world = await createWorld()
  const { linkUrl } = await arjunAsksAppa(world)
  await newPerson(world, 'Meera')
  for (let n = 0; n < 40; n += 1) must(await world.browser()('signIn', MEERA))
  const appa = world.browser(linkUrl)
  for (let n = 0; n < 150; n += 1) must(await appa('seeQuestion', {}))
  expect(world.problems).toEqual([])
})

describe('guessing a private link', () => {
  const doors: [string, (call: (linkUrl?: string) => Call, n: number) => Promise<unknown>][] = [
    ['a question', (call, n) => call(`https://anvaya.test/answer#${token(n)}`)('seeQuestion', {})],
    ['an invitation', (call, n) => seesInvitation(call(), token(n))],
    ['joining', (call, n) => joins(call(), token(n), { password: PASSWORD })],
    ['saying no', (call, n) => declines(call(), token(n))],
    ['a new password', (call, n) => call()('finishPasswordReset', { token: token(n), password: PASSWORD })],
  ]

  it.each(doors)('stops for that address, and for nobody else: %s', async (_what, attempt) => {
    const world = await createWorld()
    const { arjun, circle } = await arjunStartsACircle(world)
    must(await invite(arjun, circle, 'Meera'))
    const real = await invitationFor(world, 'Meera')
    const from = (n: number) => (linkUrl?: string) => world.browser(linkUrl, address(n))

    const tries = await triesBeforeStop((n) => attempt(from(1), n))
    expect(tries).toBeGreaterThanOrEqual(5)
    expect(tries).toBeLessThanOrEqual(PLENTY)
    must(await seesInvitation(from(2)(), real))
    must(await joins(from(2)(), real, { password: PASSWORD }))
    expect(world.problems).toEqual([])
  })
})

describe('asking for a new password', () => {
  it('sends one person only so many, wherever they are asked for, and answers alike for everybody', async () => {
    const { world } = await meeraLivesHere()
    const askFor = async (email: string, first: number) => {
      const said: string[] = []
      for (let n = 0; n < 30; n += 1) {
        said.push(JSON.stringify(await world.browser(undefined, address(first + n))('requestPasswordReset', { email })))
      }
      await world.settle()
      return said
    }
    const known = await askFor(MEERA.email, 0)
    expect(world.signIn.resets).toHaveLength(20)
    expect(await askFor('nobody@example.com', 300)).toEqual(known)
  })

  it.each<[string, (n: number) => string, number]>([
    ['one connection', () => address(1), 3],
    ['many lines rented as one', (n) => `2001:db8:7:${n.toString(16)}::1`, 15],
  ])('by a stranger on %s never keeps the person themselves from asking', async (_what, from, most) => {
    const { world } = await meeraLivesHere()
    const asks = (at: string) => world.browser(undefined, at)('requestPasswordReset', { email: MEERA.email })
    expect(await triesBeforeStop((n) => asks(from(n)))).toBe(most)
    // Refused ones don't use up anything either.
    for (let n = 0; n < 20; n += 1) expect(await asks(from(n))).toEqual(TOO_MANY)
    must(await asks(address(2)))
    await world.settle()
    expect(world.signIn.resets).toHaveLength(most + 1)
  })

  it('stops for one address that asks for many people', async () => {
    const { world } = await meeraLivesHere()
    const spread = (n: number) =>
      world.browser(undefined, address(1))('requestPasswordReset', { email: `someone-${String(n)}@example.com` })
    expect(await triesBeforeStop(spread)).toBeLessThanOrEqual(PLENTY)
  })
})

describe('what is remembered about tries', () => {
  const FROM = address(41)
  const plainHashes = (words: string[]) =>
    words.flatMap((word) =>
      (['md5', 'sha1', 'sha256'] as const).flatMap((kind) =>
        (['hex', 'base64', 'base64url'] as const).map((way) => createHash(kind).update(word).digest(way)),
      ),
    )

  it('outlives a restart, and never holds an address or an email, not even one that could be worked out', async () => {
    const { world } = await meeraLivesHere()
    const before = await everythingAndTries(world)
    await triesBeforeStop((n) => guess(world, n, FROM, 'nobody@example.com'))
    world.restart()
    expect(await guess(world, 0, FROM, 'nobody@example.com')).toEqual(TOO_MANY)

    const kept = JSON.stringify(await everythingAndTries(world))
    expect(kept).not.toBe(JSON.stringify(before))
    // There are few enough addresses to try them all, so a plain fingerprint would give one away.
    for (const word of [FROM, 'nobody@example.com', ...plainHashes([FROM, 'nobody@example.com'])]) {
      expect(kept).not.toContain(word)
    }
    expect(kept).not.toContain('wrong-guess')
  })

  it('can’t be worked out without our own secret, even by someone who can read the code', async () => {
    const linkSecret = Buffer.alloc(32, 'jasmine').toString('base64')
    // Both share one database, as two copies of Anvaya would.
    const worlds = [await createWorld(), await createWorld({ linkSecret })]
    const seen = new Set<string>()
    const left: string[][] = []
    for (const world of worlds) {
      await guess(world, 0, FROM)
      const { guess: tries = [] } = await everythingAndTries(world)
      const added = tries.filter((row) => !seen.has(row))
      for (const row of added) seen.add(row)
      // Whatever is long enough to be a fingerprint.
      left.push(added.flatMap((row) => row.match(/[\w+/-]{20,}/g) ?? []))
    }
    const [ours = [], theirs = []] = left
    expect(ours.length).toBeGreaterThan(0)
    expect(theirs).toHaveLength(ours.length)
    expect(new Set([...ours, ...theirs]).size).toBe(ours.length + theirs.length)
  })

  it('is cleared by the clean-up once it no longer matters', async () => {
    const { world } = await meeraLivesHere()
    const tries = async () => (await everythingAndTries(world)).guess?.length
    await triesBeforeStop((n) => guess(world, n, FROM))
    expect(await tries()).toBeGreaterThan(0)

    await daysPassIn(world.db, 100)
    await world.cleanUp()
    expect(await tries()).toBe(0)
  })
})
