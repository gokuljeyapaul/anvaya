import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { holding } from '../support/browser'
import { newPerson, PASSWORD, seeProfile } from '../support/circles'
import { daysPassIn } from '../support/housekeeping'
import { joins } from '../support/invitations'
import {
  addPhone,
  changePassword,
  newRecoveryCode,
  passkeyPerson,
  proofBy,
  recoverWith,
  removePasskey,
  SIGNED_OUT,
  signInWith,
  startRecovery,
  UNUSABLE,
  waysIn,
  WRONG,
} from '../support/passkeys'
import { arjunInvitesPaati, arjunStartsACircle, must, PAATI_LOGIN } from '../support/people'
import { NEW_PASSWORD, withSupabase } from '../support/with-supabase'
import type { WithSupabase } from '../support/with-supabase'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

const THIEF = '198.51.100.66'
const MEERA = { email: 'meera@example.com', password: PASSWORD }
const NOTHING_ELSE = { passkeys: [], hasRecoveryCode: false, recoveryCodeMadeAt: null }

describe('a new password by email', () => {
  let live: WithSupabase
  let world: World
  beforeEach(async () => {
    live = await withSupabase()
    ;({ world } = live)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('leaves whoever knew the old one with nothing: no phone, no passkey, no recovery code', async () => {
    const meera = await newPerson(world, 'Meera')
    const thief = world.browser(undefined, THIEF)
    must(await thief('signIn', MEERA))
    const { phone } = await addPhone(thief, "Meera's phone", { password: PASSWORD })
    const { recoveryCode } = must(await newRecoveryCode(thief, { password: PASSWORD }))

    await live.resets(meera.call, MEERA.email)
    for (const call of [thief, meera.call]) expect(await seeProfile(call)).toEqual(SIGNED_OUT)
    expect(await signInWith(thief, phone)).toEqual(WRONG)
    expect(await startRecovery(thief, recoveryCode)).toEqual(WRONG)
    expect(await thief('signIn', MEERA)).toEqual(WRONG)

    expect(must(await meera.call('signIn', { ...MEERA, password: NEW_PASSWORD })).id).toBe(meera.id)
    expect(must(await waysIn(meera.call))).toEqual({ ...NOTHING_ELSE, hasPassword: true })
  })

  it('gives Paati her email back from somebody who opened an account with it first', async () => {
    const theirs = { ...PAATI_LOGIN, password: 'the-thiefs-own' }
    const thief = world.browser(undefined, THIEF)
    must(await thief('signUp', { ...theirs, name: 'Kamala', language: 'ta-IN' }))
    const { phone } = await addPhone(thief, 'Old phone', { password: theirs.password })
    const { recoveryCode } = must(await newRecoveryCode(thief, { password: theirs.password }))

    const family = await arjunStartsACircle(world)
    const token = await arjunInvitesPaati(world, family)
    const paati = world.browser()
    expect((await joins(paati, token, { password: NEW_PASSWORD })).ok).toBe(false)
    await live.resets(paati, PAATI_LOGIN.email)
    must(await paati('signIn', { email: PAATI_LOGIN.email, password: NEW_PASSWORD }))
    must(await holding(paati, token)('acceptInvitation', {}))

    expect(await signInWith(thief, phone)).toEqual(WRONG)
    expect(await startRecovery(thief, recoveryCode)).toEqual(WRONG)
    expect((await thief('seeCircle', { circleId: family.circle.id })).ok).toBe(false)
  })

  it('that was asked for, but not chosen, changes nothing', async () => {
    const meera = await newPerson(world, 'Meera')
    const { phone } = await addPhone(meera.call, 'Phone', { password: PASSWORD })
    const { recoveryCode } = must(await newRecoveryCode(meera.call, { password: PASSWORD }))
    await live.asksForReset(world.browser(undefined, THIEF), MEERA.email)
    const wrong = { token: 'x'.repeat(43), password: NEW_PASSWORD }
    expect((await world.browser(undefined, THIEF)('finishPasswordReset', wrong)).ok).toBe(false)
    must(await seeProfile(meera.call))
    must(await signInWith(world.browser(), phone))
    must(await startRecovery(world.browser(), recoveryCode))
  })

  it('works no more with a link from before another password was chosen, but others keep theirs', async () => {
    const [meera, kamala] = [await newPerson(world, 'Meera'), await newPerson(world, 'Kamala')]
    const old = [await live.asksForReset(world.browser(), MEERA.email)]
    old.push(await live.asksForReset(world.browser(), MEERA.email))
    const hers = await live.asksForReset(world.browser(), 'kamala@example.com')
    must(await changePassword(meera.call, NEW_PASSWORD, { password: PASSWORD }))
    for (const token of old) {
      const answer = await world.browser()('finishPasswordReset', { token, password: 'the-thiefs-own' })
      expect(answer).toEqual(UNUSABLE)
    }
    must(await seeProfile(meera.call))
    must(await kamala.call('finishPasswordReset', { token: hers, password: NEW_PASSWORD }))
    // One that is asked for afterwards is good.
    await live.resets(world.browser(), MEERA.email, 'tea-in-the-garden')
  })

  it('still works after another password was refused', async () => {
    const meera = await newPerson(world, 'Meera')
    const token = await live.asksForReset(world.browser(), MEERA.email)
    expect(await changePassword(meera.call, NEW_PASSWORD, { password: 'not-this-one' })).toEqual(WRONG)
    must(await world.browser()('finishPasswordReset', { token, password: NEW_PASSWORD }))
  })
})

describe('removing a lost phone', () => {
  let world: World
  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('cancels the recovery code as well, because whoever found it may have made one', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    const lost = await addPhone(meera.call, 'Lost', await proofBy(meera, 'add_passkey'))
    const thief = world.browser(undefined, THIEF)
    must(await signInWith(thief, lost.phone))
    const proof = await proofBy({ call: thief, phone: lost.phone }, 'new_recovery_code')
    const { recoveryCode } = must(await newRecoveryCode(thief, proof))

    must(await removePasskey(meera.call, lost.passkey.id, await proofBy(meera, 'remove_passkey')))
    for (const code of [recoveryCode, meera.recoveryCode]) expect(await recoverWith(thief, code)).toEqual(WRONG)
    expect(must(await waysIn(meera.call))).toMatchObject({ hasRecoveryCode: false, recoveryCodeMadeAt: null })

    // She writes down a new one.
    const next = must(await newRecoveryCode(meera.call, await proofBy(meera, 'new_recovery_code'))).recoveryCode
    expect(must(await recoverWith(world.browser(), next)).person.id).toBe(meera.id)
  })

  it('leaves the code alone when the phone could not be removed', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    const [only] = must(await waysIn(meera.call)).passkeys
    const attempts = [only?.id ?? '', crypto.randomUUID()].map(async (id) =>
      removePasskey(meera.call, id, await proofBy(meera, 'remove_passkey')),
    )
    expect((await Promise.all(attempts)).map(({ ok }) => ok)).toEqual([false, false])
    must(await startRecovery(world.browser(), meera.recoveryCode))
  })

  it('is easier when a code that somebody else made can be seen by its date', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    const madeAgo = async () => Date.now() - Date.parse(must(await waysIn(meera.call)).recoveryCodeMadeAt ?? '')
    const DAY = 24 * 60 * 60 * 1000
    await daysPassIn(world.db, 3)
    expect(await madeAgo()).toBeGreaterThan(2.9 * DAY)
    must(await signInWith(meera.call, meera.phone))
    must(await newRecoveryCode(meera.call, await proofBy(meera, 'new_recovery_code')))
    expect(await madeAgo()).toBeLessThan(60_000)
  })
})
