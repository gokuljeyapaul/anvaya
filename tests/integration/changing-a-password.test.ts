import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson, PASSWORD, seeProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import {
  addPassword,
  addPhone,
  changePassword,
  newRecoveryCode,
  passkeyPerson,
  proofBy,
  recoverWith,
  SIGNED_OUT,
  signInWith,
  signOutOthers,
  startRecovery,
  waysIn,
  WRONG,
} from '../support/passkeys'
import { must } from '../support/people'
import { NEW_PASSWORD, withSupabase } from '../support/with-supabase'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

const MEERA = { email: 'meera@example.com', password: PASSWORD }
const CHANGED = { ...MEERA, password: NEW_PASSWORD }
const INVALID = { ok: false, error: 'invalid_request' }

/** Without email, as Anvaya starts, this is the only way to take a password away from somebody who knows it. */
describe('somebody who is signed in', () => {
  let world: World
  let meera: Someone
  beforeEach(async () => {
    ;({ world } = await withSupabase({ email: null }))
    meera = await newPerson(world, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const waysToProve: [string, () => Promise<Parameters<typeof changePassword>[2]>][] = [
    ['the present password', () => Promise.resolve({ password: PASSWORD })],
    [
      'a passkey',
      async () => {
        const { phone } = await addPhone(meera.call, 'Phone', { password: PASSWORD })
        return proofBy({ call: meera.call, phone }, 'add_password')
      },
    ],
    ['the recovery code', async () => must(await newRecoveryCode(meera.call, { password: PASSWORD }))],
  ]

  it.each(waysToProve)(
    'can choose a new password with %s, and whoever knew the old one is out',
    async (_what, prove) => {
      const thief = world.browser()
      must(await thief('signIn', MEERA))
      must(await changePassword(meera.call, NEW_PASSWORD, await prove()))
      expect(await seeProfile(thief)).toEqual(SIGNED_OUT)
      expect(await thief('signIn', MEERA)).toEqual(WRONG)
      // This phone stays.
      expect(must(await seeProfile(meera.call)).id).toBe(meera.id)
      expect(must(await world.browser()('signIn', CHANGED)).id).toBe(meera.id)
    },
  )

  it('changes nothing with a proof that is wrong, somebody else’s, or for something else', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    const { phone } = await addPhone(meera.call, 'Phone', { password: PASSWORD })
    const elsewhere = world.browser()
    must(await elsewhere('signIn', MEERA))
    for (const proof of [
      { password: 'not-this-one' },
      { recoveryCode: 'AAAA-AAAA-AAAA-AAAA-AAAA' },
      { recoveryCode: kamala.recoveryCode },
      await proofBy(kamala, 'add_password'),
      await proofBy({ call: meera.call, phone }, 'add_passkey'),
    ]) {
      expect(await changePassword(meera.call, NEW_PASSWORD, proof)).toEqual(WRONG)
    }
    must(await seeProfile(elsewhere))
    must(await world.browser()('signIn', MEERA))
    // Nor is Kamala's code used up.
    must(await startRecovery(world.browser(), kamala.recoveryCode))
    expect(await changePassword(world.browser(), NEW_PASSWORD, { password: PASSWORD })).toEqual(SIGNED_OUT)
  })

  it('gets a new recovery code when there was one, because whoever knew the old password may have made it', async () => {
    const thief = world.browser()
    must(await thief('signIn', MEERA))
    const { recoveryCode: theirs } = must(await newRecoveryCode(thief, { password: PASSWORD }))
    const { recoveryCode } = must(await changePassword(meera.call, NEW_PASSWORD, { password: PASSWORD }))
    expect(await startRecovery(thief, theirs)).toEqual(WRONG)
    expect(must(await recoverWith(world.browser(), recoveryCode ?? '')).person.id).toBe(meera.id)
  })

  it('gets none when there was none, and keeps their passkeys', async () => {
    const { phone } = await addPhone(meera.call, 'Phone', { password: PASSWORD })
    const changed = must(await changePassword(meera.call, NEW_PASSWORD, { password: PASSWORD }))
    expect(changed).toEqual({ recoveryCode: null })
    expect(must(await waysIn(meera.call))).toMatchObject({ hasRecoveryCode: false, recoveryCodeMadeAt: null })
    must(await signInWith(world.browser(), phone))
  })

  it('keeps the code on paper when it was only a first password, or was refused', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    const first = { email: 'kamala@example.com', password: PASSWORD }
    const added = must(await addPassword(kamala.call, first, await proofBy(kamala, 'add_password')))
    expect(added).toEqual({ recoveryCode: null })
    expect(await changePassword(kamala.call, NEW_PASSWORD, { password: 'not-this-one' })).toEqual(WRONG)
    must(await startRecovery(world.browser(), kamala.recoveryCode))
  })

  it('uses up a recovery code by proving something with it', async () => {
    const code = must(await newRecoveryCode(meera.call, { password: PASSWORD }))
    const next = must(await changePassword(meera.call, NEW_PASSWORD, code)).recoveryCode
    expect(next).not.toBe(code.recoveryCode)
    must(await startRecovery(world.browser(), next ?? ''))
    expect(await changePassword(meera.call, 'another-new-password', code)).toEqual(WRONG)
    expect(await startRecovery(world.browser(), code.recoveryCode)).toEqual(WRONG)
  })

  it('can’t guess a proof for long', async () => {
    const wrong = (n: number) => ({ recoveryCode: `AAAA-AAAA-AAAA-AAAA-A${String(100 + n)}` })
    const said: string[] = []
    for (let n = 0; n < 21; n += 1) {
      said.push(JSON.stringify(await changePassword(meera.call, NEW_PASSWORD, wrong(n))))
    }
    expect(said[0]).toContain('wrong_credentials')
    expect(said.at(-1)).toContain('too_many_tries')
  })

  it('must name an email when there is no password yet, and can’t change it here afterwards', async () => {
    const other = { email: 'other@example.com', password: NEW_PASSWORD }
    expect(await addPassword(meera.call, other, { password: PASSWORD })).toEqual(INVALID)
    must(await addPassword(meera.call, CHANGED, { password: PASSWORD }))
    must(await world.browser()('signIn', CHANGED))
    const kamala = await passkeyPerson(world, 'Kamala')
    expect(await changePassword(kamala.call, NEW_PASSWORD, await proofBy(kamala, 'add_password'))).toEqual(INVALID)
  })

  it('can sign out every other phone, and nobody else', async () => {
    const { phone } = await addPhone(meera.call, 'Phone', { password: PASSWORD })
    const [tablet, stranger, kamala] = [world.browser(), world.browser(), await passkeyPerson(world, 'Kamala')]
    must(await signInWith(tablet, phone))
    expect(await signOutOthers(stranger)).toEqual(SIGNED_OUT)
    must(await signOutOthers(meera.call))
    expect(await seeProfile(tablet)).toEqual(SIGNED_OUT)
    for (const { call, id } of [meera, kamala]) expect(must(await seeProfile(call)).id).toBe(id)
    // It takes away no way in, so they can come back.
    must(await signInWith(tablet, phone))
    must(await tablet('signIn', MEERA))
  })
})
