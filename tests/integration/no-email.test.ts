import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { invitationFor, invite, setRole } from '../support/circles'
import { closeAccount } from '../support/closing'
import { everything, tablesInUse } from '../support/housekeeping'
import { sendLetter } from '../support/letters'
import { arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import {
  addPhone,
  closeWithPasskey,
  inviteByName,
  joinWithPasskey,
  minutesPass,
  passkeyPerson,
  proofBy,
  signInWith,
  startRecovery,
  startSignIn,
  waysIn,
  WRONG,
} from '../support/passkeys'
import type { PasskeyPerson } from '../support/passkeys'
import { firstOn, newPhone } from '../support/software-passkey'
import { sees, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

describe('someone without an email', () => {
  let world: World
  let arjun: Call
  let circle: Circle
  let kamala: PasskeyPerson

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle } = await arjunStartsACircle(world))
    const [call, phone] = [world.browser(), newPhone()]
    const token = await inviteByName(arjun, circle, 'Kamala')
    const { person, recoveryCode } = must(await joinWithPasskey(call, token, phone))
    kamala = { call, phone, id: person.id, recoveryCode }
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const rowsOf = async (table: string) => (await world.db.query(`select 1 from ${table}`)).rows.length

  it('is asked, answers and gets letters, and nobody tries to write them an email', async () => {
    const question = { circleId: circle.id, tellerId: kamala.id, question: QUESTION, withoutJoining: false }
    const { thread } = must(await ask(arjun, question))
    must(await arjun('reply', { threadId: thread.id, said: { kind: 'text', text: 'Are you there?' } }))
    must(await sendLetter(arjun, circle, { to: { personId: kamala.id }, text: 'The jackfruit tree fell' }))
    await world.tick()
    await world.settle()
    expect(world.email.sent).toEqual([])
    expect(await sees(kamala.call)).toEqual(expect.arrayContaining(['question']))
    must(await kamala.call('seeThread', { threadId: thread.id }))
  })

  it('reaches others by email as anyone does, with their name in it', async () => {
    const me = must(await atHome(arjun)).me
    must(await sendLetter(kamala.call, circle, { to: { personId: me.id }, text: 'It bore fruit every year' }))
    await world.tick()
    expect(world.email.sent).toHaveLength(1)
    const [{ subject, text } = { subject: '', text: '' }] = world.email.sent
    expect(subject).toContain('Kamala')
    expect(subject + text).not.toMatch(/null|undefined/)
  })

  it('can run a circle and invite others, by name or by email', async () => {
    must(await setRole(arjun, circle, kamala.id, 'core'))
    must(await joinWithPasskey(world.browser(), await inviteByName(kamala.call, circle, 'Diya')))
    must(await invite(kamala.call, circle, 'Meera'))
    await world.settle()
    const [{ subject, text } = { subject: '', text: '' }] = world.email.sent
    expect(subject).toBe('Kamala invited you to Raman family')
    expect(subject + text).not.toMatch(/null|undefined/)
  })

  it('closes the account with a passkey, and nothing of them stays', async () => {
    await writes(kamala.call, 'The well in summer', [circle])
    must(await closeWithPasskey(kamala.call, (await proofBy(kamala, 'close_account')).passkey))
    await world.settle()
    expect((await atHome(kamala.call)).ok).toBe(false)
    expect(await signInWith(world.browser(), kamala.phone)).toEqual(WRONG)
    expect(await startRecovery(world.browser(), kamala.recoveryCode)).toEqual(WRONG)
    const left = JSON.stringify(await everything(world))
    for (const gone of ['Kamala', 'The well in summer', firstOn(kamala.phone).id, kamala.id]) {
      expect(left).not.toContain(gone)
    }
    for (const table of ['passkey', 'recovery_code']) expect([table, await rowsOf(table)]).toEqual([table, 0])
  })

  it('nor does the email they were invited by, which the account itself never knew', async () => {
    must(await invite(arjun, circle, 'Meera'))
    const token = await invitationFor(world, 'Meera')
    const [call, phone] = [world.browser(), newPhone()]
    must(await joinWithPasskey(call, token, phone))
    must(await closeWithPasskey(call, (await proofBy({ call, phone }, 'close_account')).passkey))
    await world.settle()
    const left = JSON.stringify(await everything(world))
    for (const gone of ['Meera', 'meera@example.com']) expect(left).not.toContain(gone)
  })

  it('also when others keep the questions they asked them', async () => {
    const question = { circleId: circle.id, tellerId: kamala.id, question: QUESTION, withoutJoining: false }
    must(await ask(arjun, question))
    must(await closeWithPasskey(kamala.call, (await proofBy(kamala, 'close_account')).passkey))
    await world.settle()
    for (const table of ['passkey', 'recovery_code']) expect([table, await rowsOf(table)]).toEqual([table, 0])
    expect(await signInWith(world.browser(), kamala.phone)).toEqual(WRONG)
  })

  it('closing takes along what was asked and never answered', async () => {
    const { passkey } = await proofBy(kamala, 'close_account')
    await proofBy(kamala, 'add_passkey')
    must(await startRecovery(world.browser(), kamala.recoveryCode))
    must(await closeWithPasskey(kamala.call, passkey))
    await world.settle()
    const { rows } = await world.db.query<{ row: string }>(
      'select to_jsonb(one)::text as row from passkey_challenge one',
    )
    for (const { row } of rows) expect(row).not.toContain(kamala.id)
  })

  it('needs a proof to close it, and a wrong one changes nothing', async () => {
    const diya = await passkeyPerson(world, 'Diya')
    const before = await everything(world)
    for (const trick of [{ verified: false }, { origin: 'https://evil.test' }, { change: 'signature' }] as const) {
      const { passkey } = await proofBy(kamala, 'close_account', trick)
      expect(await closeWithPasskey(kamala.call, passkey)).toEqual(WRONG)
    }
    const { passkey: hers } = await proofBy(diya, 'close_account')
    expect(await closeWithPasskey(kamala.call, hers)).toEqual(WRONG)
    for (const proof of [{ email: 'kamala@example.com' }, { password: 'coffee-before-dawn' }, { email: '' }]) {
      expect((await closeAccount(kamala.call, proof)).ok).toBe(false)
    }
    const after = await everything(world)
    for (const all of [before, after]) delete all.passkey_challenge
    expect(after).toEqual(before)
  })

  it('who was removed by mistake or lost every way in comes back as a new person, with nothing from before', async () => {
    await writes(kamala.call, 'Only mine')
    must(await kamala.call('signOut', {}))
    const again = world.browser()
    const { person } = must(await joinWithPasskey(again, await inviteByName(arjun, circle, 'Kamala')))
    expect(person.id).not.toBe(kamala.id)
    expect(await sees(again)).not.toContain('Only mine')
  })
})

it('wiping leaves no passkey, code or challenge', async () => {
  const world = await createWorld()
  const { phone, recoveryCode, call } = await passkeyPerson(world, 'Meera')
  await proofBy({ call, phone }, 'close_account')
  await world.wipe({ appName: 'anvaya' })
  expect(await tablesInUse(world)).toEqual([])
  expect(await signInWith(world.browser(), phone)).toEqual(WRONG)
  expect(await startRecovery(world.browser(), recoveryCode)).toEqual(WRONG)
  expect(world.problems).toEqual([])
})

it('the clean-up never takes a passkey or a code, however old, only challenges', async () => {
  const world = await createWorld()
  const { call, phone, recoveryCode } = await passkeyPerson(world, 'Meera')
  await addPhone(call, 'Tablet', await proofBy({ call, phone }, 'add_passkey'))
  must(await startSignIn(call))
  await minutesPass(world, 60 * 24 * 100)
  await world.db.exec(`update passkey set added_at = added_at - interval '3 years'`)
  await world.cleanUp()
  must(await signInWith(call, phone))
  expect(must(await waysIn(call)).passkeys).toHaveLength(2)
  must(await startRecovery(world.browser(), recoveryCode))
})

it('while the app sends no email at all, a copied link still lets somebody in', async () => {
  const world = await createWorld({ email: null })
  const { arjun, circle } = await arjunStartsACircle(world)
  const { person } = must(await joinWithPasskey(world.browser(), await inviteByName(arjun, circle, 'Diya')))
  expect(person.name).toBe('Diya')
  expect(world.problems).toEqual([])
})
