import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { handedOver, leaveView, startLeaving, VIEW_OPEN } from '../support/children'
import { seeCircles } from '../support/home'
import { PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { daysPass } from '../support/housekeeping'
import { addPhone, newRecoveryCode, startPasskey } from '../support/passkeys'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
const TOO_MANY = { ok: false, error: 'too_many_tries' }
const MEERA = { email: 'meera@example.com', password: PASSWORD }
const RIGHT = { password: PASSWORD }

let world: World
let phone: Call
/** Meera's own phone, somewhere else. */
let herOther: Call
beforeEach(async () => {
  world = await createWorld()
  phone = (await handedOver(world)).phone
  herOther = world.browser()
  must(await herOther('signIn', MEERA))
})
const childGuesses = async (times = 10) => {
  for (let n = 0; n < times; n += 1) {
    expect((await leaveView(phone, { password: `guess-${String(n)}` })).ok).toBe(false)
  }
}

describe('a child who guessed the way out ten times', () => {
  beforeEach(() => childGuesses())

  it.each<[string, () => Promise<unknown>]>([
    ['sign in', () => world.browser()('signIn', MEERA)],
    ['make a new recovery code', () => newRecoveryCode(herOther, RIGHT)],
    ['add a passkey', () => startPasskey(herOther, RIGHT)],
    ['close their account', () => closeAccount(herOther, RIGHT)],
  ])('doesn’t stop the adult, who can still %s', async (_what, attempt) => {
    expect(await attempt()).toMatchObject({ ok: true })
  })

  it('gets no further that day, even with the right password', async () => {
    expect(await leaveView(phone, RIGHT)).toEqual(TOO_MANY)
    expect(await seeCircles(phone)).toEqual(VIEW_OPEN)
    await daysPass(world, 1)
    must(await leaveView(phone, RIGHT))
    must(await seeCircles(phone))
  })
})

it('wrong passwords anywhere else don’t keep the adult from getting the phone back', async () => {
  let last: unknown
  for (let n = 0; n < 11; n += 1) last = await newRecoveryCode(herOther, { password: `guess-${String(n)}` })
  expect(last).toEqual(TOO_MANY)
  expect(await leaveView(phone, RIGHT)).toMatchObject({ ok: true })
})

it('guessing the way out many times at once gets no further than ten', async () => {
  const checked = vi.spyOn(world.signIn, 'prove')
  await Promise.all(Array.from({ length: 40 }, (_, n) => leaveView(phone, { password: `guess-${String(n)}` })))
  expect(checked.mock.calls.length).toBeLessThanOrEqual(10)
})

it('the adult’s passkey still gets the phone back after too many guesses', async () => {
  const { phone: key } = await addPhone(herOther, 'My phone', RIGHT)
  await childGuesses(11)
  const { options } = must(await startLeaving(phone))
  must(await leaveView(phone, { passkey: await key.get(options) }))
  must(await seeCircles(phone))
})
