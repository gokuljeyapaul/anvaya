import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson, PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { everything } from '../support/housekeeping'
import { must } from '../support/people'
import {
  addPassword,
  addPhone,
  finishPasskey,
  minutesPass,
  passkeyPerson,
  proofBy,
  removePasskey,
  signInWith,
  SIGNED_OUT,
  startPasskey,
  startProof,
  waysIn,
  WRONG,
} from '../support/passkeys'
import { firstOn, newPhone } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

const LAST = { ok: false, error: 'last_way_in' }
const HIDDEN = { ok: false, error: 'not_found' }
const MEERA = { email: 'meera@example.com', password: PASSWORD }

describe('ways in', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('shows passkeys by name and date, oldest first, and nothing a stranger could use', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    await addPhone(meera.call, 'The big tablet', await proofBy(meera, 'add_passkey'))
    const seen = must(await waysIn(meera.call))
    expect(seen).toMatchObject({ hasPassword: false, hasRecoveryCode: true })
    expect(seen.passkeys.map(({ name }) => name)).toEqual(["Meera's phone", 'The big tablet'])
    for (const passkey of seen.passkeys) {
      expect(Object.keys(passkey).toSorted()).toEqual(['addedAt', 'id', 'name'])
      expect(Math.abs(Date.parse(passkey.addedAt) - Date.now())).toBeLessThan(60_000)
    }
    // Not the number the phone knows it by.
    expect(JSON.stringify(seen)).not.toContain(firstOn(meera.phone).id)
    expect(await waysIn(world.browser())).toEqual(SIGNED_OUT)
  })

  it('a second phone gets in, as the same person', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    const { phone } = await addPhone(meera.call, 'Tablet', await proofBy(meera, 'add_passkey'))
    expect(must(await signInWith(world.browser(), phone)).id).toBe(meera.id)
    expect(must(await signInWith(world.browser(), meera.phone)).id).toBe(meera.id)
  })

  it('tells the phone which passkeys are there already, but only their owner’s', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    await passkeyPerson(world, 'Kamala')
    const { options } = must(await startPasskey(meera.call, await proofBy(meera, 'add_passkey')))
    expect(options.excludeCredentials?.map(({ id }) => id)).toEqual(meera.phone.kept.map(({ id }) => id))
    expect(options.user.id).toBe(firstOn(meera.phone).userId)
  })

  it('an open session is not enough for any change', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    const [first] = must(await waysIn(meera.call)).passkeys
    const { passkey } = await addPhone(meera.call, 'Tablet', await proofBy(meera, 'add_passkey'))
    const before = await everything(world)
    const wrong = [{ password: 'a-made-up-one' }, await proofBy(meera, 'close_account')]
    for (const proof of wrong) {
      expect(await startPasskey(meera.call, proof)).toEqual(WRONG)
      expect(await removePasskey(meera.call, first?.id ?? '', proof)).toEqual(WRONG)
      expect(await addPassword(meera.call, MEERA, proof)).toEqual(WRONG)
    }
    // Finishing something that was never started is no way round it.
    const { options } = must(await startProof(meera.call, 'add_passkey'))
    const made = await newPhone().create({
      ...options,
      rp: { name: 'Anvaya' },
      user: { id: 'bWU', name: 'Meera', displayName: '' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    })
    expect(await finishPasskey(meera.call, 'Sneaky', made)).toEqual(WRONG)
    const after = await everything(world)
    expect(after.passkey).toEqual(before.passkey)
    expect(passkey.name).toBe('Tablet')
  })

  it('a proof goes stale after 5 minutes, and works for one change', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    const late = await proofBy(meera, 'add_passkey')
    await minutesPass(world, 5.1)
    expect(await startPasskey(meera.call, late)).toEqual(WRONG)
    const proof = await proofBy(meera, 'add_passkey')
    must(await startPasskey(meera.call, proof))
    expect(await startPasskey(meera.call, proof)).toEqual(WRONG)
  })

  describe('removing a passkey', () => {
    it('stops it working and signs out every other phone, because this may be the lost one', async () => {
      const meera = await passkeyPerson(world, 'Meera')
      const { phone, passkey } = await addPhone(meera.call, 'Lost', await proofBy(meera, 'add_passkey'))
      const lost = world.browser()
      must(await signInWith(lost, phone))
      must(await removePasskey(meera.call, passkey.id, await proofBy(meera, 'remove_passkey')))
      expect(await signInWith(world.browser(), phone)).toEqual(WRONG)
      expect(await lost('home', {})).toEqual(SIGNED_OUT)
      expect(must(await waysIn(meera.call)).passkeys.map(({ name }) => name)).toEqual(["Meera's phone"])
      must(await signInWith(world.browser(), meera.phone))
    })

    it('is refused for the last way in, though there is a recovery code', async () => {
      const meera = await passkeyPerson(world, 'Meera')
      const [only] = must(await waysIn(meera.call)).passkeys
      expect(await removePasskey(meera.call, only?.id ?? '', await proofBy(meera, 'remove_passkey'))).toEqual(LAST)
      must(await signInWith(world.browser(), meera.phone))
    })

    it('is fine for the only one when there is a password', async () => {
      const { call } = await newPerson(world, 'Meera')
      const { phone, passkey } = await addPhone(call, 'Phone', { password: PASSWORD })
      must(await removePasskey(call, passkey.id, { password: PASSWORD }))
      expect(await signInWith(world.browser(), phone)).toEqual(WRONG)
      must(await world.browser()('signIn', MEERA))
    })

    it('of somebody else looks the same as one that never was', async () => {
      const [meera, kamala] = [await passkeyPerson(world, 'Meera'), await passkeyPerson(world, 'Kamala')]
      await addPhone(kamala.call, 'Tablet', await proofBy(kamala, 'add_passkey'))
      const [hers] = must(await waysIn(kamala.call)).passkeys
      for (const id of [hers?.id ?? '', crypto.randomUUID()]) {
        expect(await removePasskey(meera.call, id, await proofBy(meera, 'remove_passkey'))).toEqual(HIDDEN)
      }
      expect(must(await waysIn(kamala.call)).passkeys).toHaveLength(2)
    })
  })

  describe('one who has a password', () => {
    it('can add a passkey with it, and use either', async () => {
      const { call, id } = await newPerson(world, 'Meera')
      expect(must(await waysIn(call))).toEqual({ passkeys: [], hasPassword: true, hasRecoveryCode: false })
      expect(await startPasskey(call, { password: 'not-this-one' })).toEqual(WRONG)
      const { phone } = await addPhone(call, 'Phone', { password: PASSWORD })
      expect(must(await signInWith(world.browser(), phone)).id).toBe(id)
      expect(must(await world.browser()('signIn', MEERA)).id).toBe(id)
    })

    it('can prove who they are with either, also when closing the account', async () => {
      const { call } = await newPerson(world, 'Meera')
      const { phone } = await addPhone(call, 'Phone', { password: PASSWORD })
      await addPhone(call, 'Tablet', await proofBy({ call, phone }, 'add_passkey'))
      must(await closeAccount(call, { password: PASSWORD }))
      await world.settle()
      expect(await signInWith(world.browser(), phone)).toEqual(WRONG)
    })

    it('keeps their passkeys when they choose a new password', async () => {
      const { call } = await newPerson(world, 'Meera')
      const { phone } = await addPhone(call, 'Phone', { password: PASSWORD })
      must(await call('requestPasswordReset', { email: MEERA.email }))
      await world.settle()
      const token = world.signIn.resets[0]?.token ?? ''
      must(await call('finishPasswordReset', { token, password: 'jasmine-by-the-well' }))
      must(await signInWith(world.browser(), phone))
    })
  })

  describe('one who has only a passkey', () => {
    it('can add an email and password, stays the same person, and keeps what is theirs', async () => {
      const meera = await passkeyPerson(world, 'Meera')
      must(await addPassword(meera.call, MEERA, await proofBy(meera, 'add_password')))
      expect(must(await waysIn(meera.call))).toMatchObject({ hasPassword: true })
      expect(must(await world.browser()('signIn', MEERA)).id).toBe(meera.id)
      expect(must(await signInWith(world.browser(), meera.phone)).id).toBe(meera.id)
      const [only] = must(await waysIn(meera.call)).passkeys
      must(await removePasskey(meera.call, only?.id ?? '', { password: PASSWORD }))
      must(await world.browser()('signIn', MEERA))
    })

    it('never gets into somebody else’s account by naming their email', async () => {
      const { id } = await newPerson(world, 'Meera')
      const kamala = await passkeyPerson(world, 'Kamala')
      for (const password of [PASSWORD, 'another-password']) {
        const login = { email: MEERA.email, password }
        expect(await addPassword(kamala.call, login, await proofBy(kamala, 'add_password'))).toEqual(WRONG)
      }
      expect(must(await waysIn(kamala.call)).hasPassword).toBe(false)
      expect(must(await world.browser()('signIn', MEERA)).id).toBe(id)
      expect(must(await kamala.call('home', {})).me.id).toBe(kamala.id)
    })

    it('can’t use this to change a password that is there already', async () => {
      const { call } = await newPerson(world, 'Meera')
      const login = { email: 'other@example.com', password: 'jasmine-by-the-well' }
      expect(await addPassword(call, login, { password: PASSWORD })).toEqual({ ok: false, error: 'invalid_request' })
      must(await world.browser()('signIn', MEERA))
    })
  })

  it('someone with only Google can’t add one yet: knowing their email proves nothing', async () => {
    const kavya = world.browser()
    must(await kavya('finishGoogle', { code: 'kavya@example.com', state: 'state-1' }))
    const refused = await startPasskey(kavya, { email: 'kavya@example.com' } as unknown as { password: string })
    expect(refused).toEqual({ ok: false, error: 'invalid_request' })
    expect(await startPasskey(kavya, { password: 'kavya@example.com' })).toEqual(WRONG)
  })
})
