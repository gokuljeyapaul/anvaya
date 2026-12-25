import type { Circle } from '@anvaya/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { createClient } from '../../web/src/api/client'
import type { Call, ClientOptions } from '../../web/src/api/client'
import { linkTokenIn } from '../support/browser'
import { membersOf, newPerson, PASSWORD, send } from '../support/circles'
import { accepts, declines, seesInvitation } from '../support/invitations'
import { inviteByName, UNUSABLE } from '../support/passkeys'
import { arjunAsksAppa } from '../support/people'
import { askedOf } from '../support/requests'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HOLDING = [
  'seeInvitation',
  'join',
  'startPasskeyJoin',
  'finishPasskeyJoin',
  'acceptInvitation',
  'declineInvitation',
]

let world: World
let arjun: Call
let circle: Circle
let linkUrl: string
let token: string
beforeEach(async () => {
  world = await createWorld()
  ;({ arjun, circle, linkUrl } = await arjunAsksAppa(world))
  token = await inviteByName(arjun, circle, 'Kamala')
})

const holding = (secret: string) => ({ 'x-anvaya-invitation': secret })
const names = async () => (await membersOf(arjun, circle)).map(({ name }) => name)

it('travels in a header of its own, and only where an invitation is meant', async () => {
  const sent: Request[] = []
  const call = createClient({
    baseUrl: 'https://api.anvaya.test',
    linkToken: 'of-a-question',
    invitationToken: 'of-an-invitation',
    fetch: (url, init) => {
      sent.push(new Request(url, init))
      return Promise.resolve(new Response(null, { status: 204 }))
    },
  } as ClientOptions)
  for (const name of [...HOLDING, 'seeQuestion', 'seeProfile', 'startCircle'])
    await send(call, name, { name: 'Kamala' })

  for (const [n, request] of sent.entries()) {
    const said = [request.headers.get('x-anvaya-invitation'), request.headers.get('x-anvaya-link')]
    const expected =
      n < HOLDING.length ? ['of-an-invitation', null] : [null, n === HOLDING.length ? 'of-a-question' : null]
    expect([request.url, ...said]).toEqual([request.url, ...expected])
    expect(request.url + (await request.text())).not.toContain('of-a')
  }
})

it('shows the invitation, which nobody on the way may keep', async () => {
  const seen = await world.send('GET', '/invitation', holding(token))
  expect(await seen.clone().text()).toContain('Kamala')
  expect([seen.status, seen.headers.get('cache-control')]).toEqual([200, 'no-store'])
})

it('is not taken from an address or from what is said', async () => {
  const { call } = await newPerson(world, 'Diya')
  const cookie = world.cookieOf(call)
  const json = { cookie, 'content-type': 'application/json' }
  const { method, path } = askedOf('acceptInvitation')
  for (const answer of [
    await world.send('GET', `/invitation?token=${token}`, { cookie }),
    await world.send(method, `${path}?token=${token}`, json, '{}'),
    await world.send(method, path, json, JSON.stringify({ token })),
    await world.send('DELETE', `/invitation?token=${token}`, { cookie }),
  ]) {
    expect(answer.status).toBeGreaterThanOrEqual(400)
    expect(answer.status).toBeLessThan(500)
  }
  expect(await names()).not.toContain('Diya')
  // All that while the invitation itself was good.
  expect(await accepts(call, token)).toMatchObject({ ok: true })
})

it('doesn’t open a question, and the secret of a question opens no invitation', async () => {
  const question = linkTokenIn(linkUrl)
  const { call } = await newPerson(world, 'Diya')
  for (const headers of [holding(token), { 'x-anvaya-link': token }, holding(question)]) {
    expect((await world.send('GET', '/question', headers)).status, JSON.stringify(headers)).toBeGreaterThanOrEqual(400)
  }
  expect(await seesInvitation(world.browser(), question)).toEqual(UNUSABLE)
  expect(await accepts(call, question)).toEqual(UNUSABLE)
  expect(await declines(world.browser(), question)).toEqual(UNUSABLE)
  expect((await world.send('GET', '/invitation', { 'x-anvaya-link': token })).status).toBeGreaterThanOrEqual(400)
  // Both are as good as before.
  expect((await world.send('GET', '/question', { 'x-anvaya-link': question })).status).toBe(200)
  expect(await seesInvitation(world.browser(), token)).toMatchObject({ ok: true })
})

it('answers each step as it should: 201 for a new account, and 204 when there is nothing to say', async () => {
  const json = { ...holding(token), 'content-type': 'application/json' }
  const login = JSON.stringify({ email: 'kamala@example.com', password: PASSWORD })
  const joined = await world.send('POST', '/invitation/accounts', json, login)
  expect([joined.status, joined.headers.get('set-cookie')]).toEqual([201, expect.stringContaining('HttpOnly')])

  const second = await inviteByName(arjun, circle, 'Diya')
  const refused = await world.send('DELETE', '/invitation', holding(second))
  expect([refused.status, await refused.text()]).toEqual([204, ''])
  expect(await seesInvitation(world.browser(), second)).toEqual(UNUSABLE)
})
