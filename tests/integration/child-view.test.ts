import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createChild, handedOver, leaveView, NOT_FOUND, openView, seeStory, seeView } from '../support/children'
import { seeCircles } from '../support/home'
import { startLeaving, VIEW_OPEN, withAChild } from '../support/children'
import { PASSWORD, startAlone } from '../support/circles'
import { daysPass } from '../support/housekeeping'
import { must } from '../support/people'
import { passkeyPerson, proofBy, WRONG } from '../support/passkeys'
import { problem } from '../support/problems'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
const THEIRS = ['leaveChildView', 'seeChildStories', 'seeChildStory', 'seeChildView', 'startLeavingChildView']

let world: World
beforeEach(async () => {
  world = await createWorld()
})

const isForAdmins = ({ access }: Endpoint) => access.who.startsWith('admin')

describe('a phone in a child’s hand', () => {
  it('is refused everything else there is, now and whatever is added later', async () => {
    const { phone } = await handedOver(world)
    const cookie = world.cookieOf(phone)
    expect(cookie).not.toBe('')
    const others = Object.entries<Endpoint>(contract).filter(([name]) => !THEIRS.includes(name))
    expect(others.filter(([, one]) => isForAdmins(one))).toHaveLength(11)
    const letThrough: string[] = []
    for (const [name, endpoint] of others) {
      const { method, path } = endpoint
      const address = path.replaceAll(/:\w+/g, crypto.randomUUID())
      const headers = { cookie, 'content-type': 'application/json' }
      const answer = await world.send(method, address, headers, method === 'GET' ? '' : '{}')
      // Where only admins go, there is nothing for anybody. More in admins-and-a-childs-hand.test.ts.
      const expected = isForAdmins(endpoint) ? problem(404, 'not_found') : problem(403, 'child_view_open')
      if ((await answer.text()) !== JSON.stringify(expected)) letThrough.push(name)
    }
    expect(letThrough).toEqual([])
    must(await seeView(phone))
  })

  it('cannot sign in, sign up or sign out to get away', async () => {
    const { phone } = await handedOver(world)
    expect(await phone('signIn', { email: 'meera@example.com', password: PASSWORD })).toEqual(VIEW_OPEN)
    const another = { name: 'Kid', email: 'kid@example.com', password: PASSWORD, language: 'en-IN' } as const
    expect(await phone('signUp', another)).toEqual(VIEW_OPEN)
    expect(await phone('signOut', {})).toEqual(VIEW_OPEN)
    must(await seeView(phone))
  })

  it('opens no private link either', async () => {
    const family = await handedOver(world)
    const { linkUrl } = must(
      await family.arjun.call('ask', {
        circleId: family.circle.id,
        tellerId: family.appaId,
        question: { kind: 'text', text: 'Were you ever afraid?' },
        withoutJoining: true,
      }),
    )
    const token = new URL(linkUrl).hash.slice(1)
    const headers = { cookie: world.cookieOf(family.phone), 'x-anvaya-link': token }
    const answer = await world.send('GET', contract.seeQuestion.path, headers)
    expect(await answer.text()).not.toContain('afraid')
    expect(answer.status).toBe(403)
  })

  it('leaves the adult’s other phones, and everybody else, as they were', async () => {
    const { arjun } = await handedOver(world)
    const herOther = world.browser()
    must(await herOther('signIn', { email: 'meera@example.com', password: PASSWORD }))
    must(await seeCircles(herOther))
    must(await seeCircles(arjun.call))
    for (const call of [herOther, arjun.call]) {
      expect((await seeView(call)).ok).toBe(false)
      expect((await leaveView(call, { password: PASSWORD })).ok).toBe(false)
    }
  })

  it('can’t be opened for someone else’s child', async () => {
    const { arjun, child } = await withAChild(world)
    expect(await openView(arjun.call, child.id)).toEqual(NOT_FOUND)
    must(await seeCircles(arjun.call))
  })
})

describe('getting the phone back', () => {
  it('takes the adult’s own password, and then everything is there again', async () => {
    const { phone, storyId } = await handedOver(world)
    expect(await leaveView(phone, { password: 'open-sesame' })).toEqual(WRONG)
    expect(await seeCircles(phone)).toEqual(VIEW_OPEN)
    must(await leaveView(phone, { password: PASSWORD }))
    must(await seeCircles(phone))
    expect((await seeView(phone)).ok).toBe(false)
    expect((await seeStory(phone, storyId)).ok).toBe(false)
  })

  it('is not proved by an email, which the whole family knows', async () => {
    const { phone } = await handedOver(world)
    expect((await leaveView(phone, { email: 'meera@example.com' } as unknown as { password: string })).ok).toBe(false)
    expect(await seeCircles(phone)).toEqual(VIEW_OPEN)
  })

  it('stops a child who keeps guessing', async () => {
    const { phone } = await handedOver(world)
    let answer = ''
    for (let n = 0; n < 30 && answer !== 'too_many_tries'; n += 1) {
      const tried = await leaveView(phone, { password: `guess-${String(n)}` })
      answer = tried.ok ? 'let out' : tried.error
    }
    expect(answer).toBe('too_many_tries')
    expect(await seeCircles(phone)).toEqual(VIEW_OPEN)
  })

  it('takes a passkey asked for this, and not one asked for something else', async () => {
    const meera = await passkeyPerson(world, 'Meera')
    const circle = must(await startAlone(meera.call, 'Raman family'))
    const child = must(await createChild(meera.call, circle))
    const forAnother = await proofBy(meera, 'close_account')
    must(await openView(meera.call, child.id))
    expect(await leaveView(meera.call, forAnother)).toEqual(WRONG)
    const { options } = must(await startLeaving(meera.call))
    must(await leaveView(meera.call, { passkey: await meera.phone.get(options) }))
    must(await seeCircles(meera.call))
  })

  it('must be possible, so whoever has no way in left can’t open it', async () => {
    const { call } = await passkeyPerson(world, 'Meera')
    const circle = must(await startAlone(call, 'Raman family'))
    const child = must(await createChild(call, circle))
    await world.db.query('delete from passkey')
    expect(await openView(call, child.id)).toEqual({ ok: false, error: 'way_in_needed' })
    must(await seeCircles(call))
  })
})

it('what is kept of an open view goes once its session is over', async () => {
  await handedOver(world)
  const open = async () => (await world.db.query('select 1 from child_view')).rows.length
  await daysPass(world, 80)
  await world.cleanUp()
  expect(await open()).toBe(1)
  await daysPass(world, 11)
  await world.cleanUp()
  expect(await open()).toBe(0)
})
