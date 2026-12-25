import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD, relativeIn, startAlone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { daysPassIn } from '../support/housekeeping'
import { joins, seesInvitation } from '../support/invitations'
import { sendLetter } from '../support/letters'
import { TOO_MANY } from '../support/new-accounts'
import { arjunInvitesPaati, arjunStartsACircle, FAMILY, must, PAATI_LOGIN } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let world: World
beforeEach(async () => {
  world = await createWorld()
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

describe('one person', () => {
  const invites = (call: Call, circle: Pick<Circle, 'id'>, n: number, hasEmail = true) => {
    const who = { kind: 'new', name: `Cousin ${String(n)}`, callName: 'Cousin', language: 'en-IN' } as const
    return call('invite', { circleId: circle.id, who, ...(hasEmail && { email: `cousin-${String(n)}@example.com` }) })
  }

  it('can send 30 invitations a day, with or without email and from however many circles', async () => {
    const { call } = await newPerson(world, 'Meera')
    const circles = [must(await startAlone(call, 'Ours')), must(await startAlone(call, 'Theirs'))] as const
    for (let n = 0; n < 30; n += 1) must(await invites(call, circles[n % 2 === 0 ? 0 : 1], n, n % 3 > 0))
    for (const circle of circles) expect(await invites(call, circle, 30)).toEqual(TOO_MANY)
    // Nobody else is held up, not even in the same circle or behind the same address.
    const { arjun, circle } = await arjunStartsACircle(world)
    must(await invites(arjun, circle, 31))
    await daysPassIn(world.db, 1)
    must(await call('signIn', { email: 'meera@example.com', password: PASSWORD }))
    must(await invites(call, circles[0], 32))
  })

  it('can’t cancel the invitations of somebody whose email they only wrote down', async () => {
    const token = await arjunInvitesPaati(world, await arjunStartsACircle(world))
    const stranger = world.browser()
    must(await stranger('signUp', { ...PAATI_LOGIN, password: PASSWORD, name: 'Nobody', language: 'en-IN' }))
    must(await closeAccount(stranger, { password: PASSWORD }))
    await world.settle()
    must(await seesInvitation(world.browser(), token))
    must(await joins(world.browser(), token, { password: PAATI_LOGIN.password }))
  })
})

describe('an email', () => {
  /** What programs for email turn into a link by themselves. */
  const LOOKS_LIKE_A_LINK = /[\p{L}\p{N}]\.[\p{L}]{2,}|@[\p{L}\p{N}]/u
  const ours = /https:\/\/anvaya\.test\/\S+/g
  const read = (text: string) => text.replaceAll(/\p{Cf}/gu, '')
  const emails = async () => {
    await world.settle()
    await world.tick()
    return world.email.sent.map(({ subject, text }) => `${subject}\n${text}`)
  }

  it('never makes a link out of a name, and still says it as it is', async () => {
    const meera = world.browser()
    must(
      await meera('signUp', {
        name: 'pay.evil.example',
        email: 'm@example.com',
        password: PASSWORD,
        language: 'en-IN',
      }),
    )
    const circle = must(await startAlone(meera, 'evil.example/x'))
    const who = { kind: 'new', name: 'R.Kumar', callName: 'me@evil.example', language: 'en-IN' } as const
    must(await meera('invite', { circleId: circle.id, email: 'kumar@example.com', who }))
    const diya = await relativeIn(world, circle, 'Diya')
    must(await sendLetter(meera, circle, { to: { personId: diya.id }, text: 'The mangoes came' }))

    const sent = await emails()
    expect(sent.length).toBeGreaterThanOrEqual(2)
    for (const one of sent) expect(one.replaceAll(ours, '')).not.toMatch(LOOKS_LIKE_A_LINK)
    for (const name of ['pay.evil.example', 'evil.example/x', 'Hello R.Kumar'])
      expect(read(sent.join())).toContain(name)
    // Our own link is as it should be.
    expect(sent.join('\n')).toMatch(/^https:\/\/anvaya\.test\/join#[\w-]{32,}$/m)
  })

  it('has nothing more in it for a name from before this rule, which is still shown and can still be closed', async () => {
    const old = 'www.evil.example\nhttps://evil.example/pay'
    const { arjun, circle } = await arjunStartsACircle(world)
    await world.db.query('update circle set name = $1 where id = $2', [old, circle.id])
    expect(must(await arjun('seeCircle', { circleId: circle.id })).name).toBe(old)
    const who = { kind: 'new', name: 'Kamala', callName: 'Paati', language: 'ta-IN' } as const
    must(await arjun('invite', { circleId: circle.id, email: 'kamala@example.com', who }))
    for (const one of await emails()) {
      const rest = one.replaceAll(ours, '')
      expect(rest).not.toMatch(LOOKS_LIKE_A_LINK)
      expect(rest).not.toMatch(/:\/\//)
      expect(one.split('\n')[0]).toContain('invited you to')
    }
    expect(world.email.sent.every(({ subject }) => !/[\r\n]/.test(subject))).toBe(true)
    must(await closeCircle(arjun, circle, old))
    must(await startAlone(arjun, FAMILY.name))
  })
})
