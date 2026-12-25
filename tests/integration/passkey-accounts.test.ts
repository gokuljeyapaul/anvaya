import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson, startAlone } from '../support/circles'
import { FAMILY, must } from '../support/people'
import { finishSignIn, passkeyPerson, signInWith, startAccount, startSignIn } from '../support/passkeys'
import { firstOn, SITE_ID } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

describe('an account with a passkey', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('needs only a name, and can start a circle at once', async () => {
    const { call, id } = await passkeyPerson(world, 'Meera')
    expect(must(await call('startCircle', FAMILY)).members).toHaveLength(2)
    expect(must(await atHome(call)).me).toEqual({ id, name: 'Meera', language: 'ta-IN', joined: true })
    expect(world.email.sent).toEqual([])
  })

  it('is asked for so that the phone finds it by itself, checks who holds it, and says nothing about its maker', async () => {
    const { options } = must(await startAccount(world.browser(), 'Meera'))
    expect(options.rp).toEqual({ id: SITE_ID, name: 'Anvaya' })
    expect(options.authenticatorSelection).toMatchObject({ residentKey: 'required', userVerification: 'required' })
    expect(options.attestation).toBe('none')
    expect(options.excludeCredentials ?? []).toEqual([])
    // Phones show this name beside the passkey.
    expect(options.user.name).toBe('Meera')
    for (const shown of Object.values(options.user)) expect(shown).not.toMatch(/null|undefined|@/)
    expect(Buffer.from(options.challenge, 'base64url').length).toBeGreaterThanOrEqual(16)
  })

  it('keeps a number for each account on the phone that says nothing about the person', async () => {
    const numbers = await Promise.all(
      ['Meera', 'Meera'].map(async (name) => must(await startAccount(world.browser(), name)).options.user.id),
    )
    expect(new Set(numbers).size).toBe(2)
    for (const number of numbers) expect(Buffer.from(number, 'base64url').toString()).not.toContain('Meera')
  })

  it('makes nobody until the passkey is there', async () => {
    must(await startAccount(world.browser(), 'Meera'))
    expect((await world.db.query('select 1 from person')).rows).toEqual([])
    const kept = JSON.stringify((await world.db.query('select * from passkey_challenge')).rows)
    expect(kept).not.toContain('Meera')
  })

  it('opens on a new browser without typing anything', async () => {
    const { call, phone, id } = await passkeyPerson(world, 'Meera')
    const circle = must(await startAlone(call, 'Our house'))
    const elsewhere = world.browser()
    expect(must(await signInWith(elsewhere, phone)).id).toBe(id)
    expect(must(await atHome(elsewhere)).circles.map((one) => one.id)).toEqual([circle.id])
  })

  it('opens a session as good and as short-lived as any other', async () => {
    const { call, phone } = await passkeyPerson(world, 'Meera')
    const elsewhere = world.browser()
    must(await signInWith(elsewhere, phone))
    expect(world.cookieOf(elsewhere)).toMatch(/^__Host-session=/)
    must(await elsewhere('signOut', {}))
    expect(await atHome(elsewhere)).toEqual({ ok: false, error: 'sign_in_required' })
    must(await atHome(call))
  })

  it('is asked for in the same way whoever is there, and names no passkey', async () => {
    const before = must(await startSignIn(world.browser())).options
    await passkeyPerson(world, 'Meera')
    await newPerson(world, 'Kamala')
    const after = must(await startSignIn(world.browser())).options
    expect(after).toEqual({ ...before, challenge: after.challenge })
    expect(after.challenge).not.toBe(before.challenge)
    expect(after).toMatchObject({ rpId: SITE_ID, userVerification: 'required' })
    expect(after.allowCredentials ?? []).toEqual([])
  })

  it('works with a passkey that counts, one that never does, and one that starts counting again', async () => {
    // Synced passkeys always say 0. A restored phone may count from an earlier number.
    const { phone } = await passkeyPerson(world, 'Meera')
    for (const counter of [0, 0, 7, 3, 0]) must(await signInWith(world.browser(), phone, { counter }))
  })

  it('can’t be made to look like somebody else’s by changing the number the phone sends along', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    const kamala = await passkeyPerson(world, 'Kamala')
    const call = world.browser()
    const { options } = must(await startSignIn(call))
    const answer = await kamala.phone.get(options)
    answer.response.userHandle = firstOn(meera.phone).userId
    const entered = await finishSignIn(call, answer)
    expect(entered.ok ? entered.data.id : kamala.id).toBe(kamala.id)
  })
})
