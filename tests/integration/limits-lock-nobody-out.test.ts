import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson, PASSWORD, seeProfile, startAlone } from '../support/circles'
import { joins, seesInvitation } from '../support/invitations'
import {
  finishAccount,
  inviteByName,
  newRecoveryCode,
  passkeyPerson,
  recoverWith,
  signInWith,
  startAccount,
  startSignIn,
  WRONG,
} from '../support/passkeys'
import { must } from '../support/people'
import { signsUp, TOO_MANY } from '../support/new-accounts'
import { newPhone } from '../support/software-passkey'
import { NEW_PASSWORD, withSupabase } from '../support/with-supabase'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 40_000 })

/** A phone company puts a whole town behind one address, and a stranger may be among them. */
const SHARED = '198.51.100.66'
const MEERA = { email: 'meera@example.com', password: PASSWORD }
const isTooMany = (answer: unknown) => JSON.stringify(answer).includes('too_many_tries')

/** How many tries went through before it stopped. */
async function untilStopped(most: number, attempt: (n: number) => Promise<unknown>): Promise<number> {
  for (let n = 0; n < most; n += 1) if (isTooMany(await attempt(n))) return n
  return Infinity
}
const guess = (world: World, n: number, from: string, email = MEERA.email) =>
  world.browser(undefined, from)('signIn', { email, password: `wrong-guess-${String(n)}` })
/** Another line each time, all of them rented as one. */
const rented = (n: number, block = 7) => `2001:db8:${String(block)}:${n.toString(16)}::1`

let world: World
beforeEach(async () => {
  world = await createWorld()
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

describe('somebody else behind the same address', () => {
  it.each<[string, (call: ReturnType<World['browser']>, n: number) => Promise<unknown>]>([
    ['trying links', (call, n) => seesInvitation(call, String(n).padStart(64, 'a'))],
    ['asking for new passwords', (call, n) => call('requestPasswordReset', { email: `x${String(n)}@example.com` })],
  ])('can’t stop Meera from signing in by %s', async (_what, attempt) => {
    await newPerson(world, 'Meera')
    const tries = await untilStopped(120, (n) => attempt(world.browser(undefined, SHARED), n))
    expect(tries).toBeLessThanOrEqual(100)
    must(await world.browser(undefined, SHARED)('signIn', MEERA))
  })

  it('can’t stop her passkey by asking for challenges without end', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    for (let n = 0; n < 320; n += 1) must(await startSignIn(world.browser(undefined, SHARED)))
    must(await signInWith(world.browser(undefined, SHARED), meera.phone))
    // Somebody new, too.
    const [call, phone] = [world.browser(undefined, SHARED), newPhone()]
    const { options } = must(await startAccount(call, 'Diya'))
    must(await finishAccount(call, 'Diya', await phone.create(options)))
  })
})

describe('whoever is locked out by strangers', () => {
  const lockOut = async () => {
    const tries = await untilStopped(100, (n) => guess(world, n, `198.51.101.${String(n)}`))
    expect(tries).toBeLessThanOrEqual(100)
    expect(await world.browser()('signIn', MEERA)).toEqual(TOO_MANY)
  }

  it('gets in again with a new password from their inbox', async () => {
    const live = await withSupabase()
    ;({ world } = live)
    await newPerson(world, 'Meera')
    await lockOut()
    const home = world.browser()
    await live.resets(home, MEERA.email)
    must(await home('signIn', { ...MEERA, password: NEW_PASSWORD }))
  })

  it('gets in again after coming back with a recovery code', async () => {
    const { call } = await newPerson(world, 'Meera')
    const { recoveryCode } = must(await newRecoveryCode(call, { password: PASSWORD }))
    await lockOut()
    must(await recoverWith(world.browser(), recoveryCode))
    must(await world.browser()('signIn', MEERA))
  })
})

describe('somebody who rents thousands of lines', () => {
  it('can’t lock an account for its owner', async () => {
    await newPerson(world, 'Meera')
    const tries = await untilStopped(100, (n) => guess(world, n, rented(n)))
    // Phone companies put many people in one such block.
    expect(tries).toBeGreaterThan(10)
    expect(tries).toBeLessThanOrEqual(50)
    must(await world.browser()('signIn', MEERA))
    expect(await guess(world, 0, rented(0, 8))).toEqual(WRONG)
  })

  it('can’t use up the day’s new accounts for everybody', async () => {
    world = await createWorld({ newAccountsNetworkMax: 2 })
    const opens = (n: number, block = 7) =>
      signsUp(world.browser(undefined, rented(n, block)), `Robot ${String(block)} ${String(n)}`)
    const made = await untilStopped(20, (n) => opens(n))
    expect(made).toBeGreaterThan(2)
    expect(made).toBeLessThanOrEqual(10)
    must(await opens(0, 8))
    must(await signsUp(world.browser(), 'Meera'))
  })
})

describe('trying passwords somewhere else than at the front door', () => {
  /** The guesser's own circle, and an invitation to nobody. A try that fails leaves it good. */
  async function invitation() {
    const { call } = await newPerson(world, 'Diya')
    return inviteByName(call, must(await startAlone(call, 'Mine')), 'Nobody')
  }
  const joinsAs = (token: string, password: string) =>
    joins(world.browser(undefined, SHARED), token, { email: MEERA.email, password })

  it('joining with an email that has an account counts as signing in, before anybody checks the password', async () => {
    await newPerson(world, 'Meera')
    const token = await invitation()
    const asked = [vi.spyOn(world.signIn, 'signIn'), vi.spyOn(world.signIn, 'prove')]
    const tries = await untilStopped(60, (n) => joinsAs(token, `wrong-guess-${String(n)}`))
    expect(tries).toBeLessThanOrEqual(20)
    const before = asked.map(({ mock }) => mock.calls.length)
    expect(await joinsAs(token, PASSWORD)).toEqual(TOO_MANY)
    expect(asked.map(({ mock }) => mock.calls.length)).toEqual(before)
    // One count for both doors, and only for whoever was guessing.
    expect(await world.browser(undefined, SHARED)('signIn', MEERA)).toEqual(TOO_MANY)
    must(await world.browser()('signIn', MEERA))
  })

  it('and signing in counts for joining', async () => {
    await newPerson(world, 'Meera')
    const token = await invitation()
    await untilStopped(20, (n) => guess(world, n, SHARED))
    expect(await joinsAs(token, 'wrong-guess')).toEqual(TOO_MANY)
  })
})

describe('asking which emails have an account, by opening one', () => {
  it('stops after a few, for a new email as well, and never keeps anybody from signing in', async () => {
    await newPerson(world, 'Meera')
    const attempt = (email: string) => signsUp(world.browser(undefined, SHARED), 'Diya', email)
    const tries = await untilStopped(110, () => attempt(MEERA.email))
    // A family that forgot who has an account is not a program.
    expect(tries).toBeGreaterThanOrEqual(12)
    expect(tries).toBeLessThanOrEqual(100)
    expect(await attempt('nobody@example.com')).toEqual(TOO_MANY)
    must(await world.browser(undefined, SHARED)('signIn', MEERA))
    must(await signsUp(world.browser(), 'Diya'))
  })
})

describe('a phone that signed in to an account before', () => {
  /** Signed out, so all it still holds is that it was here. */
  async function knownPhone(name: string, address?: string) {
    const { id } = await newPerson(world, name)
    const call = world.browser(undefined, address)
    must(await call('signIn', { email: `${name.toLowerCase()}@example.com`, password: PASSWORD }))
    must(await call('signOut', {}))
    return { call, id }
  }
  const lockEverywhere = async (email = MEERA.email) => {
    await untilStopped(100, (n) => guess(world, n, `198.51.101.${String(n)}`, email))
    expect(await world.browser()('signIn', { ...MEERA, email })).toEqual(TOO_MANY)
  }

  it('isn’t stopped by what strangers guessed, whether from everywhere or from its own address', async () => {
    const { call, id } = await knownPhone('Meera', SHARED)
    await lockEverywhere()
    await untilStopped(100, (n) => guess(world, n, SHARED, `someone-${String(n)}@example.com`))
    expect(await world.browser(undefined, SHARED)('signIn', { ...MEERA, email: 'x@example.com' })).toEqual(TOO_MANY)
    expect(must(await call('signIn', MEERA)).id).toBe(id)
  })

  it('has a small limit of its own', async () => {
    const { call } = await knownPhone('Meera')
    const tries = await untilStopped(60, (n) => call('signIn', { ...MEERA, password: `wrong-${String(n)}` }))
    expect(tries).toBeGreaterThanOrEqual(5)
    expect(tries).toBeLessThanOrEqual(20)
    expect(await call('signIn', MEERA)).toEqual(TOO_MANY)
  })

  it('is not known any more once its owner has come back with a recovery code elsewhere', async () => {
    const { call: lost } = await knownPhone('Meera')
    const home = world.browser()
    must(await home('signIn', MEERA))
    const { recoveryCode } = must(await newRecoveryCode(home, { password: PASSWORD }))
    must(await recoverWith(home, recoveryCode))
    must(await home('signOut', {}))
    await lockEverywhere()
    expect(await lost('signIn', MEERA)).toEqual(TOO_MANY)
    // The one in their hand still is.
    must(await home('signIn', MEERA))
  })

  it('is known only to that account, and can’t be made up', async () => {
    const { call } = await knownPhone('Meera')
    await newPerson(world, 'Kamala')
    await lockEverywhere('kamala@example.com')
    expect(await call('signIn', { email: 'kamala@example.com', password: PASSWORD })).toEqual(TOO_MANY)

    await lockEverywhere()
    const [mark = ''] = world.cookiesOf(call).split('; ')
    expect(mark).toMatch(/^__Host-phone=.{20,}/)
    const signsIn = async (cookie: string) => {
      const headers = { cookie, 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.9' }
      return (await world.send('POST', '/sessions', headers, JSON.stringify(MEERA))).status
    }
    const [name = '', value = ''] = mark.split('=')
    const changed = (value.startsWith('a') ? 'b' : 'a') + value.slice(1)
    for (const cookie of [`${name}=${changed}`, `${name}=${MEERA.email}`, `${name}=`]) {
      expect(await signsIn(cookie), cookie).toBe(429)
    }
    expect(await signsIn(mark)).toBe(200)
  })

  it('is nobody without the password, and what it holds names nobody', async () => {
    const { call, id } = await knownPhone('Meera')
    const cookie = world.cookiesOf(call)
    expect(cookie).not.toBe('')
    expect(world.cookieOf(call)).toBe('')
    expect((await seeProfile(call)).ok).toBe(false)
    for (const word of [id, 'meera', Buffer.from(MEERA.email).toString('base64url').slice(0, 12)]) {
      expect(cookie).not.toContain(word)
    }
  })
})
