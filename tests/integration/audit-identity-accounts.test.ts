import { expect, it, vi } from 'vitest'
import { holding } from '../support/browser'
import { newPerson, PASSWORD, seeProfile, startAlone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { createTestDatabase } from '../support/database'
import { joins, seesInvitation } from '../support/invitations'
import {
  addPassword,
  addPhone,
  finishRecovery,
  inviteByName,
  newRecoveryCode,
  passkeyPerson,
  proofBy,
  removePasskey,
  signInWith,
  startAccount,
  startRecovery,
  startSignIn,
  waysIn,
  WRONG,
} from '../support/passkeys'
import { arjunInvitesPaati, arjunStartsACircle, must, PAATI_LOGIN } from '../support/people'
import { newPhone } from '../support/software-passkey'
import { portOf, signsInOver } from '../support/supabase'
import { createWorld } from '../support/world'

/**
 * Security review. Each test shows an attack that WORKS today, so it passes while the hole is there. Whoever closes a
 * hole turns its last expectations around.
 */
vi.setConfig({ testTimeout: 40_000 })

const THIEF = '198.51.100.66'
const TOO_MANY = { ok: false, error: 'too_many_tries' }
const NEW_PASSWORD = 'jasmine-by-the-well'

/** Anvaya with the real Supabase adapter, in front of the stand-in. `hold` runs before each query. */
async function liveWorld(hold: (sql: string) => Promise<void> = () => Promise.resolve()) {
  const db = await createTestDatabase()
  const plain = portOf(db)
  const { signIn, resets, supabase } = await signsInOver({
    query: async (sql, params) => {
      await hold(sql)
      return plain.query(sql, params)
    },
    transaction: (work) => plain.transaction(work),
  })
  return { world: await createWorld({ db, signIn }), resets, supabase }
}
const tokenIn = (linkUrl = '') => new URL(linkUrl).hash.slice(1)

it('ATTACK: opens an account with Paati’s email first, and still gets in after she has taken it back by email', async () => {
  const { world, resets } = await liveWorld()
  const thief = world.browser(undefined, THIEF)
  must(await thief('signUp', { ...PAATI_LOGIN, password: 'the-thiefs-own', name: 'Kamala', language: 'ta-IN' }))
  const { phone } = await addPhone(thief, 'Old phone', { password: 'the-thiefs-own' })
  const { recoveryCode } = must(await newRecoveryCode(thief, { password: 'the-thiefs-own' }))

  // Paati is invited, and hears that her email has an account. So she asks for a new password, as anybody would.
  const family = await arjunStartsACircle(world)
  const token = await arjunInvitesPaati(world, family)
  const paati = world.browser()
  expect((await joins(paati, token, { password: NEW_PASSWORD })).ok).toBe(false)
  must(await paati('requestPasswordReset', { email: PAATI_LOGIN.email }))
  await world.settle()
  must(await paati('finishPasswordReset', { token: tokenIn(resets.at(-1)?.linkUrl), password: NEW_PASSWORD }))
  must(await paati('signIn', { email: PAATI_LOGIN.email, password: NEW_PASSWORD }))
  must(await holding(paati, token)('acceptInvitation', {}))

  // The thief never saw her inbox.
  const later = world.browser(undefined, THIEF)
  must(await signInWith(later, phone))
  must(await later('seeCircle', { circleId: family.circle.id }))
  must(await startRecovery(world.browser(undefined, THIEF), recoveryCode))
})

it('ATTACK: somebody who knew the password once stays in after a password reset', async () => {
  const { world, resets } = await liveWorld()
  const meera = await newPerson(world, 'Meera')
  const thief = world.browser(undefined, THIEF)
  must(await thief('signIn', { email: 'meera@example.com', password: PASSWORD }))
  const { phone } = await addPhone(thief, "Meera's phone", { password: PASSWORD })

  must(await meera.call('requestPasswordReset', { email: 'meera@example.com' }))
  await world.settle()
  must(await meera.call('finishPasswordReset', { token: tokenIn(resets.at(-1)?.linkUrl), password: NEW_PASSWORD }))
  expect((await seeProfile(thief)).ok).toBe(false)
  expect(must(await signInWith(thief, phone)).id).toBe(meera.id)
})

it('ATTACK: a thief’s recovery code outlives the removal of the lost phone, and nothing shows it', async () => {
  const world = await createWorld()
  const meera = await passkeyPerson(world, 'Meera')
  const tablet = await addPhone(meera.call, 'Tablet', await proofBy(meera, 'add_passkey'))
  const before = must(await waysIn(meera.call))

  // The lost phone.
  const thief = world.browser(undefined, THIEF)
  must(await signInWith(thief, tablet.phone))
  const proof = await proofBy({ call: thief, phone: tablet.phone }, 'new_recovery_code')
  const { recoveryCode } = must(await newRecoveryCode(thief, proof))
  // What Meera sees is the same as ever.
  expect(must(await waysIn(meera.call))).toEqual(before)

  must(await removePasskey(meera.call, tablet.passkey.id, await proofBy(meera, 'remove_passkey')))
  const { options } = must(await startRecovery(thief, recoveryCode))
  const back = must(await finishRecovery(thief, recoveryCode, await newPhone().create(options)))
  expect(back.person.id).toBe(meera.id)
  // And it was Meera who got signed out.
  expect((await seeProfile(meera.call)).ok).toBe(false)
})

it('ATTACK: without email, as at the start, a stolen password can never be changed or taken away', async () => {
  const world = await createWorld({ email: null })
  const meera = await newPerson(world, 'Meera')
  const proof = { password: PASSWORD }
  const change = { email: 'meera@example.com', password: NEW_PASSWORD }
  expect(await addPassword(meera.call, change, proof)).toEqual({ ok: false, error: 'invalid_request' })
  expect(await meera.call('requestPasswordReset', { email: change.email })).toEqual({ ok: false, error: 'not_ready' })
  // Not even after she got a passkey, and came back with a recovery code.
  await addPhone(meera.call, 'Phone', proof)
  const { recoveryCode } = must(await newRecoveryCode(meera.call, proof))
  const call = world.browser()
  const { options } = must(await startRecovery(call, recoveryCode))
  must(await finishRecovery(call, recoveryCode, await newPhone().create(options)))
  expect(must(await world.browser(undefined, THIEF)('signIn', { ...change, ...proof })).id).toBe(meera.id)
})

it('ATTACK: whoever types Paati’s email into an account and closes it cancels the invitations sent to her', async () => {
  const world = await createWorld()
  const family = await arjunStartsACircle(world)
  const token = await arjunInvitesPaati(world, family)
  must(await seesInvitation(world.browser(), token))

  const stranger = world.browser(undefined, THIEF)
  must(await stranger('signUp', { ...PAATI_LOGIN, password: PASSWORD, name: 'Nobody', language: 'en-IN' }))
  // While that account is there, she can't join with a password.
  expect((await joins(world.browser(), token, { password: NEW_PASSWORD })).ok).toBe(false)
  must(await closeAccount(stranger, { password: PASSWORD }))
  await world.settle()
  expect(await seesInvitation(world.browser(), token)).toEqual({ ok: false, error: 'link_unusable' })
})

it('ATTACK: opening an account says which emails have one, as often as one likes', async () => {
  const world = await createWorld()
  await newPerson(world, 'Meera')
  const stranger = () => world.browser(undefined, THIEF)
  const about = { name: 'X', language: 'en-IN', password: PASSWORD } as const
  for (let n = 0; n < 150; n += 1) {
    expect(await stranger()('signUp', { ...about, email: 'meera@example.com' })).toEqual(WRONG)
  }
  must(await stranger()('signUp', { ...about, email: 'nobody@example.com' }))
})

it('ATTACK: wrong links from one phone keep everybody behind the same connection from signing in with a password', async () => {
  const world = await createWorld()
  await newPerson(world, 'Meera')
  for (let n = 0; n < 90; n += 1) await seesInvitation(world.browser(undefined, THIEF), String(n).padStart(64, 'a'))
  // Meera has never been wrong. She only has the same phone company.
  const meera = world.browser(undefined, THIEF)
  expect(await meera('signIn', { email: 'meera@example.com', password: PASSWORD })).toEqual(TOO_MANY)
})

it('ATTACK: asking 300 times keeps everybody behind the same connection from signing in with a passkey', async () => {
  const world = await createWorld()
  await passkeyPerson(world, 'Meera')
  for (let n = 0; n < 300; n += 1) must(await startSignIn(world.browser(undefined, THIEF)))
  expect(await startSignIn(world.browser(undefined, THIEF))).toEqual(TOO_MANY)
  expect(await startAccount(world.browser(undefined, THIEF), 'Diya')).toEqual(TOO_MANY)
})

it('ATTACK: one rented /48 locks Meera out everywhere, and a new password from her inbox doesn’t help', async () => {
  const { world, resets } = await liveWorld()
  await newPerson(world, 'Meera')
  const email = 'meera@example.com'
  for (let n = 0; n < 90; n += 1) {
    const from = world.browser(undefined, `2001:db8:7:${n.toString(16)}::1`)
    expect(await from('signIn', { email, password: 'wrong-guess' })).toEqual(WRONG)
  }
  const home = world.browser()
  expect(await home('signIn', { email, password: PASSWORD })).toEqual(TOO_MANY)
  must(await home('requestPasswordReset', { email }))
  await world.settle()
  must(await home('finishPasswordReset', { token: tokenIn(resets.at(-1)?.linkUrl), password: NEW_PASSWORD }))
  expect(await home('signIn', { email, password: NEW_PASSWORD })).toEqual(TOO_MANY)
})

it('ATTACK: one rented /48 uses up the day’s new accounts for everybody', async () => {
  const world = await createWorld()
  for (let n = 0; n < 200; n += 1) {
    const from = world.browser(undefined, `2001:db8:7:${n.toString(16)}::1`)
    const about = { name: 'X', language: 'en-IN', password: PASSWORD } as const
    must(await from('signUp', { ...about, email: `robot-${String(n)}@example.com` }))
  }
  expect(await startAccount(world.browser(), 'Meera')).toEqual(TOO_MANY)
})

it('ATTACK (a race): a sign-in with the old password that began before a reset is open after it', async () => {
  let release: () => void = () => undefined
  let isHeld: (() => void) | null = null
  const { world, resets } = await liveWorld(async (sql) => {
    if (!isHeld || !sql.startsWith('insert into session')) return
    isHeld()
    isHeld = null
    await new Promise<void>((resolve) => (release = resolve))
  })
  const meera = await newPerson(world, 'Meera')
  must(await meera.call('requestPasswordReset', { email: 'meera@example.com' }))
  await world.settle()

  const reached = new Promise<void>((resolve) => (isHeld = resolve))
  const thief = world.browser(undefined, THIEF)
  const late = thief('signIn', { email: 'meera@example.com', password: PASSWORD })
  await reached
  must(await meera.call('finishPasswordReset', { token: tokenIn(resets.at(-1)?.linkUrl), password: NEW_PASSWORD }))
  release()
  must(await late)
  expect(must(await seeProfile(thief)).id).toBe(meera.id)
})

it('ATTACK (a race): a sign-in with a passkey that is just being removed is open after it', async () => {
  let release: () => void = () => undefined
  let isHeld: (() => void) | null = null
  const { world } = await liveWorld(async (sql) => {
    if (!isHeld || !sql.startsWith('insert into session')) return
    isHeld()
    isHeld = null
    await new Promise<void>((resolve) => (release = resolve))
  })
  const meera = await passkeyPerson(world, 'Meera')
  const lost = await addPhone(meera.call, 'Lost', await proofBy(meera, 'add_passkey'))
  const proof = await proofBy(meera, 'remove_passkey')
  const reached = new Promise<void>((resolve) => (isHeld = resolve))
  const thief = world.browser(undefined, THIEF)
  const late = signInWith(thief, lost.phone)
  await reached
  must(await removePasskey(meera.call, lost.passkey.id, proof))
  release()
  must(await late)
  expect(must(await seeProfile(thief)).id).toBe(meera.id)
})

it('ATTACK: joining tries passwords of an account without any limit, and does more work for the right one', async () => {
  const world = await createWorld()
  await newPerson(world, 'Meera')
  // The thief's own circle, and an invitation to nobody. A try that fails leaves it good.
  const thief = await newPerson(world, 'Thief')
  const circle = must(await startAlone(thief.call, 'Mine'))
  const token = await inviteByName(thief.call, circle, 'Nobody')
  const checked = vi.spyOn(world.signIn, 'signIn')
  const queriesFor = async (password: string) => {
    const before = world.queries.length
    const answer = await joins(world.browser(undefined, THIEF), token, { email: 'meera@example.com', password })
    expect(answer.ok).toBe(false)
    return world.queries.length - before
  }
  for (let n = 0; n < 200; n += 1) await queriesFor(`wrong-guess-${String(n)}`)
  // Told "too many" since the 91st, but each was still asked of the sign-in service.
  expect(checked).toHaveBeenCalledTimes(200)
  // The answer says nothing. What it cost, and so how long it took, does.
  expect(await queriesFor(PASSWORD)).toBeGreaterThan(await queriesFor('wrong-guess'))
  // And Meera's own account never counted one of them.
  must(await world.browser()('signIn', { email: 'meera@example.com', password: PASSWORD }))
})
