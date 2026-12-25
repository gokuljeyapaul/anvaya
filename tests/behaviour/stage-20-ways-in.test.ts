import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson, PASSWORD } from '../support/circles'
import { daysPassIn } from '../support/housekeeping'
import { sendLetter } from '../support/letters'
import { moveIn, signsUp, TOO_MANY } from '../support/new-accounts'
import { arjunAsksAppa, arjunStartsACircle, must } from '../support/people'
import {
  addPhone,
  changePassword,
  closeWithPasskey,
  finishRecovery,
  finishSignIn,
  inviteByName,
  joinWithPasskey,
  minutesPass,
  newRecoveryCode,
  passkeyPerson,
  proofBy,
  removePasskey,
  signInWith,
  signOutOthers,
  SIGNED_OUT,
  startPasskey,
  startRecovery,
  startSignIn,
  waysIn,
  WRONG,
} from '../support/passkeys'
import { newPhone } from '../support/software-passkey'
import { sees } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
const HOME = '198.51.100.7'

describe('20. Ways in', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('20.1 A passkey works only on our own site, and only after the phone has checked who is holding it.', async () => {
    const { phone } = await passkeyPerson(world, 'Kamala')
    expect(await signInWith(world.browser(), phone, { origin: 'https://evil.test' })).toEqual(WRONG)
    expect(await signInWith(world.browser(), phone, { verified: false })).toEqual(WRONG)
    must(await signInWith(world.browser(), phone))
  })

  it('20.2 What a phone is asked to sign works once, for 5 minutes, and only for what it was asked for.', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    const answer = await kamala.phone.get(must(await startSignIn(world.browser())).options)
    must(await finishSignIn(world.browser(), answer))
    expect(await finishSignIn(world.browser(), answer)).toEqual(WRONG)

    const late = await kamala.phone.get(must(await startSignIn(world.browser())).options)
    await minutesPass(world, 5.1)
    expect(await finishSignIn(world.browser(), late)).toEqual(WRONG)

    const toSignIn = await kamala.phone.get(must(await startSignIn(world.browser())).options)
    expect(await closeWithPasskey(kamala.call, toSignIn)).toEqual(WRONG)
  })

  it('20.3 Someone without an email gets a recovery code, shown once. It works once, and a new one takes its place.', async () => {
    const { id, recoveryCode } = await passkeyPerson(world, 'Kamala')
    const recover = async (code: string) => {
      const { options } = must(await startRecovery(world.browser(), code))
      return must(await finishRecovery(world.browser(), code, await newPhone().create(options)))
    }
    const { person, recoveryCode: next } = await recover(recoveryCode)
    expect(person.id).toBe(id)
    expect(await startRecovery(world.browser(), recoveryCode)).toEqual(WRONG)
    expect((await recover(next)).person.id).toBe(id)
  })

  it('20.4 Nobody can open an account for someone else, not even a core member. Losing every way in means joining again as a new person.', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const before = must(await joinWithPasskey(world.browser(), await inviteByName(arjun, circle, 'Kamala'))).person
    const who = { kind: 'already_here', personId: before.id } as const
    expect((await arjun('invite', { circleId: circle.id, email: 'arjun-two@example.com', who })).ok).toBe(false)
    // Whatever changes a way in is about whoever asks, and takes nobody else's number.
    const changes = Object.entries<Endpoint>(contract).filter(([, { path }]) =>
      /^\/(?:me|sessions|accounts|recoveries|password-resets)\b/.test(path),
    )
    expect(changes.map(([name]) => name)).toContain('finishRecovery')
    for (const [name, { input }] of changes) expect(Object.keys(input.shape), name).not.toContain('personId')

    const again = must(await joinWithPasskey(world.browser(), await inviteByName(arjun, circle, 'Kamala'))).person
    expect(again.id).not.toBe(before.id)
  })

  it('20.5 Someone signed in can add a passkey, see theirs by name and date, and remove one, but never their last way in.', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    const { passkey } = await addPhone(kamala.call, 'The big tablet', await proofBy(kamala, 'add_passkey'))
    const { passkeys } = must(await waysIn(kamala.call))
    expect(passkeys.map(({ name }) => name)).toEqual(["Kamala's phone", 'The big tablet'])
    expect(passkeys.every(({ addedAt }) => !Number.isNaN(Date.parse(addedAt)))).toBe(true)
    must(await removePasskey(kamala.call, passkey.id, await proofBy(kamala, 'remove_passkey')))
    const last = passkeys[0]?.id ?? ''
    expect(await removePasskey(kamala.call, last, await proofBy(kamala, 'remove_passkey'))).toEqual({
      ok: false,
      error: 'last_way_in',
    })
  })

  it('20.6 Changing a way in needs a fresh proof of who they are, not only an open session.', async () => {
    const { call } = await newPerson(world, 'Meera')
    expect(await startPasskey(call, { password: 'somebody-found-this-phone' })).toEqual(WRONG)
    const { phone } = await addPhone(call, 'My phone', { password: PASSWORD })
    must(await signInWith(world.browser(), phone))
  })

  it('20.7 Nobody can find out who has an account, or whose a passkey is.', async () => {
    const empty = must(await startSignIn(world.browser())).options
    await passkeyPerson(world, 'Kamala')
    const { options } = must(await startSignIn(world.browser()))
    expect({ ...options, challenge: '' }).toEqual({ ...empty, challenge: '' })
    const stranger = newPhone()
    await stranger.create({
      challenge: 'bWFkZSB1cA',
      rp: { name: 'Anvaya' },
      user: { id: 'bWU', name: 'Nobody', displayName: '' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    })
    expect(await signInWith(world.browser(), stranger)).toEqual(WRONG)
  })

  it('20.8 Everything works without an email, from joining to closing the account.', async () => {
    const { arjun, circle } = await arjunAsksAppa(world)
    const [call, phone] = [world.browser(), newPhone()]
    const { person } = must(await joinWithPasskey(call, await inviteByName(arjun, circle, 'Kamala'), phone))
    must(await sendLetter(arjun, circle, { to: { personId: person.id }, text: 'The mangoes came' }))
    await world.tick()
    expect(await sees(call)).toContain('letter')
    expect(world.email.sent).toEqual([])
    must(await closeWithPasskey(call, (await proofBy({ call, phone }, 'close_account')).passkey))
    await world.settle()
    expect(await signInWith(world.browser(), phone)).toEqual(WRONG)
  })

  it('20.9 Up to 10 new accounts a day can be opened from one home, and up to 200 in all of Anvaya, which is a setting. The second number never stops anybody with a good invitation.', async () => {
    await moveIn(world, HOME, 10)
    expect(await signsUp(world.browser(undefined, HOME), 'Diya')).toEqual(TOO_MANY)
    const small = await createWorld({ newAccountsDailyMax: 2 })
    const { arjun, circle } = await arjunStartsACircle(small)
    must(await signsUp(small.browser(), 'Meera'))
    expect(await signsUp(small.browser(undefined, HOME), 'Diya')).toEqual(TOO_MANY)
    must(await joinWithPasskey(small.browser(undefined, HOME), await inviteByName(arjun, circle, 'Diya')))
  })

  it('20.10 Whoever is refused for that can come back the next day. It never stops anybody who has an account from signing in.', async () => {
    const { phone } = await passkeyPerson(world, 'Kamala')
    await moveIn(world, HOME, 10)
    expect(await signsUp(world.browser(undefined, HOME), 'Diya')).toEqual(TOO_MANY)
    must(await signInWith(world.browser(undefined, HOME), phone))
    await daysPassIn(world.db, 1)
    must(await signsUp(world.browser(undefined, HOME), 'Diya'))
  })

  it('20.11 Someone signed in can choose a new password with a fresh proof. That signs out every other phone, and puts a new recovery code in place of the old one. They can also sign those phones out and change nothing else.', async () => {
    const [{ call }, tablet] = [await newPerson(world, 'Meera'), world.browser()]
    const login = { email: 'meera@example.com', password: PASSWORD }
    const comesIn = async (password: string) => must(await tablet('signIn', { ...login, password }))
    await comesIn(PASSWORD)
    expect(await changePassword(call, 'jasmine-by-the-well', { password: 'not-hers-at-all' })).toEqual(WRONG)
    const { recoveryCode: old } = must(await newRecoveryCode(call, { password: PASSWORD }))
    const { recoveryCode } = must(await changePassword(call, 'jasmine-by-the-well', { password: PASSWORD }))
    expect(await startRecovery(world.browser(), old)).toEqual(WRONG)
    must(await startRecovery(world.browser(), recoveryCode ?? ''))
    expect(await waysIn(tablet)).toEqual(SIGNED_OUT)
    expect(await tablet('signIn', login)).toEqual(WRONG)
    await comesIn('jasmine-by-the-well')
    must(await signOutOthers(call))
    expect(await waysIn(tablet)).toEqual(SIGNED_OUT)
    must(await waysIn(call))
  })

  it('20.12 Removing a passkey cancels the recovery code as well, and whoever looks at their ways in sees when theirs was made.', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    const { passkey } = await addPhone(kamala.call, 'Lost', await proofBy(kamala, 'add_passkey'))
    const madeAt = Date.parse(must(await waysIn(kamala.call)).recoveryCodeMadeAt ?? '')
    expect(Math.abs(Date.now() - madeAt)).toBeLessThan(60_000)
    must(await removePasskey(kamala.call, passkey.id, await proofBy(kamala, 'remove_passkey')))
    expect(await startRecovery(world.browser(), kamala.recoveryCode)).toEqual(WRONG)
    expect(must(await waysIn(kamala.call)).recoveryCodeMadeAt).toBeNull()
  })

  it('20.13 However often strangers guess, they never lock somebody out of a phone that has signed in to that account before.', async () => {
    const { call } = await newPerson(world, 'Meera')
    const login = { email: 'meera@example.com', password: PASSWORD }
    must(await call('signIn', login))
    must(await call('signOut', {}))
    for (let n = 0; n < 100; n += 1) {
      await world.browser(undefined, `198.51.101.${String(n)}`)('signIn', { ...login, password: 'wrong-guess' })
    }
    expect(await world.browser()('signIn', login)).toEqual(TOO_MANY)
    must(await call('signIn', login))
  })
})
