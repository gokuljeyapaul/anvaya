import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import { everythingAndTries } from '../support/housekeeping'
import { must } from '../support/people'
import {
  finishRecovery,
  newRecoveryCode,
  passkeyPerson,
  proofBy,
  signInWith,
  SIGNED_OUT,
  startRecovery,
  waysIn,
  WRONG,
} from '../support/passkeys'
import type { Entered, PasskeyPerson } from '../support/passkeys'
import type { Call, Result } from '../../web/src/api/client'
import { newPhone } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

const TOO_MANY = { ok: false, error: 'too_many_tries' }
/** Easy to write down: groups of four, without the letters that look like a number. 100 bits or more. */
const ON_PAPER = /^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){4,7}$/

describe('a recovery code', () => {
  let world: World
  let meera: PasskeyPerson

  beforeEach(async () => {
    world = await createWorld()
    meera = await passkeyPerson(world, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  async function recover(call: Call, code: string, phone = newPhone()): Promise<Result<Entered>> {
    const started = await startRecovery(call, code)
    return started.ok ? finishRecovery(call, code, await phone.create(started.data.options)) : started
  }

  it('can be written on paper, and is different for everybody', async () => {
    const codes = [meera.recoveryCode, (await passkeyPerson(world, 'Kamala')).recoveryCode]
    for (const code of codes) expect(code).toMatch(ON_PAPER)
    expect(new Set(codes).size).toBe(2)
  })

  it('is shown once, and kept only as a fingerprint', async () => {
    const plain = meera.recoveryCode.replaceAll('-', '')
    const seen = [must(await waysIn(meera.call)), must(await atHome(meera.call)), await everythingAndTries(world)]
    for (const code of [meera.recoveryCode, plain, plain.toLowerCase()]) {
      expect(JSON.stringify(seen)).not.toContain(code)
    }
    expect(must(await waysIn(meera.call)).hasRecoveryCode).toBe(true)
  })

  it('puts a passkey on a new phone, and gives back the same person with all that is theirs', async () => {
    const circle = must(await startAlone(meera.call, 'Our house'))
    const [call, phone] = [world.browser(), newPhone()]
    const { person } = must(await recover(call, meera.recoveryCode, phone))
    expect(person.id).toBe(meera.id)
    expect(must(await atHome(call)).circles.map(({ id }) => id)).toEqual([circle.id])
    expect(must(await signInWith(world.browser(), phone)).id).toBe(meera.id)
  })

  it('signs out every other phone, because one of them may be lost', async () => {
    must(await recover(world.browser(), meera.recoveryCode))
    expect(await atHome(meera.call)).toEqual(SIGNED_OUT)
    // The old passkey is still in the list, so its owner can remove it, or a thief's.
    const call = world.browser()
    must(await signInWith(call, meera.phone))
    expect(must(await waysIn(call)).passkeys).toHaveLength(2)
  })

  it('works once, and the new one works after it', async () => {
    const { recoveryCode: next } = must(await recover(world.browser(), meera.recoveryCode))
    expect(next).toMatch(ON_PAPER)
    expect(next).not.toBe(meera.recoveryCode)
    expect(await recover(world.browser(), meera.recoveryCode)).toEqual(WRONG)
    must(await recover(world.browser(), next))
  })

  it('is not used up by looking, by giving up halfway, or by a phone that refuses', async () => {
    const call = world.browser()
    for (let n = 0; n < 2; n += 1) must(await startRecovery(call, meera.recoveryCode))
    const { options } = must(await startRecovery(call, meera.recoveryCode))
    const passkey = await newPhone().create(options, { verified: false })
    expect(await finishRecovery(call, meera.recoveryCode, passkey)).toEqual(WRONG)
    must(await recover(call, meera.recoveryCode))
  })

  it('can be typed as people type: small letters, spaces, no dashes', async () => {
    const typed = ` ${meera.recoveryCode.toLowerCase().replaceAll('-', ' ')} `
    must(await recover(world.browser(), typed))
  })

  it('that is wrong opens nothing, and says no more than any other refusal', async () => {
    const almost = meera.recoveryCode.replace(/.$/, (last) => (last === '7' ? '8' : '7'))
    const call = world.browser()
    for (const code of [almost, 'AAAA-AAAA-AAAA-AAAA-AAAA']) expect(await startRecovery(call, code)).toEqual(WRONG)
    // A challenge of somebody else's own recovery doesn't help.
    const kamala = await passkeyPerson(world, 'Kamala')
    const { options } = must(await startRecovery(call, kamala.recoveryCode))
    expect(await finishRecovery(call, meera.recoveryCode, await newPhone().create(options))).toEqual(WRONG)
    expect(await atHome(call)).toEqual(SIGNED_OUT)
  })

  it('can be guessed only a few times from one address, but the right one always works', async () => {
    const attempt = (n: number) =>
      startRecovery(world.browser(undefined, '198.51.100.9'), `AAAA-AAAA-AAAA-AAAA-A${String(100 + n)}`)
    let tries = 0
    while (tries < 100 && JSON.stringify(await attempt(tries)) !== JSON.stringify(TOO_MANY)) tries += 1
    expect(tries).toBeGreaterThanOrEqual(5)
    expect(tries).toBeLessThanOrEqual(20)
    // Nobody guesses one of 120 bits. But a stranger may share this connection with a whole town.
    must(await recover(world.browser(undefined, '198.51.100.9'), meera.recoveryCode))
    expect(await attempt(200)).toEqual(TOO_MANY)
    expect(await startRecovery(world.browser(undefined, '198.51.100.9'), meera.recoveryCode)).toEqual(TOO_MANY)
  })

  it('can be replaced with a fresh proof, and the lost one stops working', async () => {
    expect(await newRecoveryCode(meera.call, { password: 'made-up-here' })).toEqual(WRONG)
    const { recoveryCode } = must(await newRecoveryCode(meera.call, await proofBy(meera, 'new_recovery_code')))
    expect(await startRecovery(world.browser(), meera.recoveryCode)).toEqual(WRONG)
    must(await recover(world.browser(), recoveryCode))
  })

  it('is not made for someone with an email, unless they ask', async () => {
    const { call } = await newPerson(world, 'Diya')
    expect(must(await waysIn(call)).hasRecoveryCode).toBe(false)
    const { recoveryCode } = must(await newRecoveryCode(call, { password: PASSWORD }))
    expect(must(await waysIn(call)).hasRecoveryCode).toBe(true)
    must(await recover(world.browser(), recoveryCode))
  })
})
