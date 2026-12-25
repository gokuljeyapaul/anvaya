import type { Circle } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { daysPassIn } from '../support/housekeeping'
import { accepts, joins } from '../support/invitations'
import { DOORS, emailOf, FROM_ONE_HOME, moveIn, signsUp, signsUpWithPasskey, TOO_MANY } from '../support/new-accounts'
import { addPhone, finishAccount, finishJoin, finishRecovery, inviteByName } from '../support/passkeys'
import { joinWithPasskey, passkeyPerson, signInWith, startAccount, startJoin, startRecovery } from '../support/passkeys'
import { ARJUN, arjunStartsACircle, must } from '../support/people'
import { expectProblem } from '../support/problems'
import { everythingIn } from '../support/requests'
import { newPhone } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

const HOME = '198.51.100.7'
const ELSEWHERE = '198.51.100.8'

let world: World
let arjun: Call
let circle: Circle
beforeEach(async () => {
  world = await createWorld()
  ;({ arjun, circle } = await arjunStartsACircle(world))
})
const atHome = () => world.browser(undefined, HOME)
const elsewhere = () => world.browser(undefined, ELSEWHERE)
const people = async () => (await world.db.query('select 1 from person where login_id is not null')).rows.length

describe('new accounts from one home', () => {
  it.each(DOORS)('are ten in a day, and the last can be opened %s', async (_how, opens) => {
    await moveIn(world, HOME, FROM_ONE_HOME - 1)
    must(await opens(atHome(), 'Kamala', { arjun, circle }))
    const before = await people()
    expect(await opens(atHome(), 'Diya', { arjun, circle })).toEqual(TOO_MANY)
    expect(await people()).toBe(before)
    must(await opens(elsewhere(), 'Meera', { arjun, circle }))
    expect(world.problems).toEqual([])
  })

  it.each(DOORS)('count when they are opened %s', async (_how, opens) => {
    must(await opens(atHome(), 'Kamala', { arjun, circle }))
    await moveIn(world, HOME, FROM_ONE_HOME - 1)
    expect(await signsUp(atHome(), 'Diya')).toEqual(TOO_MANY)
  })

  it('are counted for a whole home on the newer internet', async () => {
    for (let n = 1; n <= FROM_ONE_HOME; n += 1)
      await moveIn(world, `2001:db8:12:34::${String(n)}`, 1, `Phone ${String(n)}`)
    expect(await signsUp(world.browser(undefined, '2001:db8:12:34:ffff::1'), 'Diya')).toEqual(TOO_MANY)
    must(await signsUp(world.browser(undefined, '2001:db8:12:35::1'), 'Diya'))
  })

  it('give no place back when one is closed', async () => {
    await moveIn(world, HOME, FROM_ONE_HOME - 1)
    const kamala = atHome()
    must(await signsUp(kamala, 'Kamala'))
    must(await closeAccount(kamala, { password: PASSWORD }))
    await world.settle()
    expect(await signsUp(atHome(), 'Diya')).toEqual(TOO_MANY)
  })

  it('can be opened again the next day', async () => {
    await moveIn(world, HOME, FROM_ONE_HOME)
    world.restart()
    expect(await signsUp(atHome(), 'Diya')).toEqual(TOO_MANY)
    await daysPassIn(world.db, 1)
    await moveIn(world, HOME, FROM_ONE_HOME, 'Guest')
    expect(await signsUp(atHome(), 'Diya')).toEqual(TOO_MANY)
  })
})

it('from one home can be more or fewer than ten, when it is set so', async () => {
  world = await createWorld({ newAccountsNetworkMax: FROM_ONE_HOME + 2 })
  ;({ arjun, circle } = await arjunStartsACircle(world))
  await moveIn(world, HOME, FROM_ONE_HOME + 1)
  must(await joinWithPasskey(atHome(), await inviteByName(arjun, circle, 'Kamala')))
  expect(await signsUp(atHome(), 'Diya')).toEqual(TOO_MANY)
  expect(await joinWithPasskey(atHome(), await inviteByName(arjun, circle, 'Diya'))).toEqual(TOO_MANY)

  world = await createWorld({ newAccountsNetworkMax: 1 })
  await moveIn(world, HOME, 1)
  expect(await startAccount(atHome(), 'Diya')).toEqual(TOO_MANY)
  must(await signsUp(elsewhere(), 'Diya'))
})

it('trying in vain, or starting and giving up, counts for nothing', async () => {
  const phone = newPhone()
  const wrong = await phone.create(must(await startAccount(atHome(), 'Kamala')).options, {
    origin: 'https://evil.test',
  })
  const signUp = vi.spyOn(world.signIn, 'signUp')
  for (let n = 0; n <= FROM_ONE_HOME; n += 1) {
    expect((await signsUp(atHome(), 'Kamala', ARJUN.email)).ok).toBe(false)
    expect((await finishAccount(atHome(), 'Kamala', wrong)).ok).toBe(false)
    must(await startAccount(atHome(), 'Kamala'))
    must(await startJoin(atHome(), await inviteByName(arjun, circle, 'Kamala')))
    const taken = { email: ARJUN.email, password: 'not-his-password' }
    expect((await joins(atHome(), await inviteByName(arjun, circle, 'Kamala'), taken)).ok).toBe(false)
    signUp.mockRejectedValueOnce(new Error('The sign-in service is down'))
    expect((await signsUp(atHome(), 'Kamala')).ok).toBe(false)
  }
  await moveIn(world, HOME, FROM_ONE_HOME)
  expect(await signsUp(atHome(), 'Diya')).toEqual(TOO_MANY)
})

it('a circle that is full takes nothing from the ten', async () => {
  const small = await createWorld({ circlePeopleMax: 3 })
  const family = await arjunStartsACircle(small)
  const tokens = [await inviteByName(family.arjun, family.circle, 'Kamala')]
  tokens.push(await inviteByName(family.arjun, family.circle, 'Diya'))
  const [first = '', second = ''] = tokens
  const phone = newPhone()
  const call = small.browser(undefined, HOME)
  const { options } = must(await startJoin(call, second))
  must(await joinWithPasskey(small.browser(undefined, ELSEWHERE), first))
  const answer = await phone.create(options)
  expect(await finishJoin(call, second, answer)).toEqual({ ok: false, error: 'circle_full' })
  const login = { email: 'diya@example.com', password: PASSWORD }
  expect(await joins(call, second, login)).toEqual({ ok: false, error: 'circle_full' })
  await moveIn(small, HOME, FROM_ONE_HOME)
})

describe('the refusal', () => {
  beforeEach(() => moveIn(world, HOME, FROM_ONE_HOME))

  const signsUpRaw = (details: object) => {
    const headers = { 'cf-connecting-ip': HOME, 'content-type': 'application/json' }
    return world.send('POST', '/accounts', headers, JSON.stringify(details))
  }

  it('is the same whether or not the email has an account, and nothing is made or asked', async () => {
    const asked = (['signUp', 'signIn'] as const).map((name) => vi.spyOn(world.signIn, name))
    const answers: unknown[] = []
    for (const email of ['nobody@example.com', ARJUN.email]) {
      const answer = await signsUpRaw({ ...ARJUN, email, password: PASSWORD })
      await expectProblem(answer, 429, 'too_many_tries')
      answers.push(await everythingIn(answer))
      expect(await joins(atHome(), await inviteByName(arjun, circle, 'Kamala'), { email, password: PASSWORD })).toEqual(
        TOO_MANY,
      )
    }
    expect(answers[1]).toEqual(answers[0])
    for (const one of asked) expect(one).not.toHaveBeenCalled()
  })

  it('comes before a phone makes a passkey that would open nothing', async () => {
    expect(await startAccount(atHome(), 'Kamala')).toEqual(TOO_MANY)
    expect(await startJoin(atHome(), await inviteByName(arjun, circle, 'Kamala'))).toEqual(TOO_MANY)
  })

  it('leaves the invitation good, for the next day or from somewhere else', async () => {
    const [today, tomorrow] = [await inviteByName(arjun, circle, 'Kamala'), await inviteByName(arjun, circle, 'Diya')]
    const login = { email: 'kamala@example.com', password: PASSWORD }
    expect(await joins(atHome(), today, login)).toEqual(TOO_MANY)
    must(await joins(elsewhere(), today, login))
    expect(await joinWithPasskey(atHome(), tomorrow)).toEqual(TOO_MANY)
    await daysPassIn(world.db, 1)
    must(await joinWithPasskey(atHome(), tomorrow))
  })

  it('never meets anybody who has an account', async () => {
    const paati = await passkeyPerson(world, 'Paati')
    must(await atHome()('signIn', { email: emailOf('Cousin 1'), password: PASSWORD }))
    must(await signInWith(atHome(), paati.phone))
    const { options } = must(await startRecovery(atHome(), paati.recoveryCode))
    const recovered = must(await finishRecovery(atHome(), paati.recoveryCode, await newPhone().create(options)))
    expect(recovered.person.id).toBe(paati.id)
    const cousin = atHome()
    must(await cousin('signIn', { email: emailOf('Cousin 1'), password: PASSWORD }))
    await addPhone(cousin, 'My phone', { password: PASSWORD })
    must(await accepts(cousin, await inviteByName(arjun, circle, 'Cousin')))
    expect(world.problems).toEqual([])
  })
})

it('a passkey made just before the last place went opens nothing, and leaves nobody', async () => {
  const [call, joining] = [atHome(), atHome()]
  const token = await inviteByName(arjun, circle, 'Diya')
  const answer = await newPhone().create(must(await startAccount(call, 'Kamala')).options)
  const joins = await newPhone().create(must(await startJoin(joining, token)).options)
  await moveIn(world, HOME, FROM_ONE_HOME)
  const before = await people()
  expect(await finishAccount(call, 'Kamala', answer)).toEqual(TOO_MANY)
  expect(await finishJoin(joining, token, joins)).toEqual(TOO_MANY)
  expect(await people()).toBe(before)
  must(await joinWithPasskey(elsewhere(), token))
})

describe('new accounts in all of Anvaya', () => {
  const home = (n: number) => `203.0.113.${String(n + 20)}`

  it('are 200 in a day, when nothing else is set', async () => {
    for (let n = 0; n < 20; n += 1) await moveIn(world, home(n), n === 0 ? 9 : 10, `Family ${String(n)}`)
    // Arjun was the first.
    expect(await signsUp(elsewhere(), 'Diya')).toEqual(TOO_MANY)
    expect(await signsUpWithPasskey(elsewhere(), 'Diya')).toEqual(TOO_MANY)
  })

  it('never stop anybody with a good invitation, except for the ten of their home', async () => {
    world = await createWorld({ newAccountsDailyMax: 3 })
    ;({ arjun, circle } = await arjunStartsACircle(world))
    must(await joinWithPasskey(world.browser(undefined, home(1)), await inviteByName(arjun, circle, 'Kamala')))
    await moveIn(world, home(2), 1)
    for (const [call, name] of [
      [elsewhere(), 'Diya'] as const,
      [world.browser(undefined, home(3)), 'Meera'] as const,
    ]) {
      expect(await signsUp(call, name)).toEqual(TOO_MANY)
      expect(await startAccount(call, name)).toEqual(TOO_MANY)
    }
    // Whoever has no good one is a stranger like any other.
    expect((await joins(elsewhere(), 'x'.repeat(43), { email: 'diya@example.com', password: PASSWORD })).ok).toBe(false)

    const invited = async (n: number) => inviteByName(arjun, circle, `Cousin ${String(n)}`)
    for (let n = 1; n <= FROM_ONE_HOME; n += 1) {
      const login = { email: `cousin-${String(n)}@example.org`, password: PASSWORD }
      const token = await invited(n)
      if (n % 2 === 0) must(await joinWithPasskey(atHome(), token))
      else must(await joins(atHome(), token, login))
    }
    expect(await joinWithPasskey(atHome(), await invited(11))).toEqual(TOO_MANY)
    must(await joinWithPasskey(elsewhere(), await invited(12)))

    await daysPassIn(world.db, 1)
    await newPerson(world, 'Meera')
    expect(world.problems).toEqual([])
  })
})
