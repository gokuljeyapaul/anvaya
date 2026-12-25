import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createFakeSignIn } from '../../api/src/integrations/fake'
import { newPerson, PASSWORD, seeProfile, send, startAlone } from '../support/circles'
import { previewFor, TITLE, withAChild } from '../support/children'
import { createTestDatabase } from '../support/database'
import { joins, seesInvitation } from '../support/invitations'
import { inviteByName, passkeyPerson, recoverWith, signInWith, UNUSABLE } from '../support/passkeys'
import { arjunAsksAppa, ARJUN, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let before: World
/** The same Anvaya, after somebody saw LINK_SECRET and it was replaced. */
let after: World
beforeEach(async () => {
  const [db, signIn] = [await createTestDatabase(), createFakeSignIn()]
  before = await createWorld({ db, signIn })
  after = await createWorld({ db, signIn, linkSecret: Buffer.alloc(32, 'jasmine').toString('base64') })
})
afterEach(() => {
  expect([...before.problems, ...after.problems]).toEqual([])
})
const asks = (world: World, method: string, path: string, cookie: string, body: object) =>
  world.send(method, path, { cookie, 'content-type': 'application/json' }, JSON.stringify(body))

it('every private link from before is dead, and new ones work', async () => {
  const { arjun, circle, linkUrl } = await arjunAsksAppa(before)
  const token = await inviteByName(arjun, circle, 'Kamala')
  must(await before.browser(linkUrl)('seeQuestion', {}))
  must(await seesInvitation(before.browser(), token))

  expect(await after.browser(linkUrl)('seeQuestion', {})).toEqual(UNUSABLE)
  expect(await seesInvitation(after.browser(), token)).toEqual(UNUSABLE)
  const login = { email: 'thief@example.com', password: PASSWORD }
  expect((await joins(after.browser(), token, login)).ok).toBe(false)

  const again = after.browser()
  must(await again('signIn', { email: ARJUN.email, password: ARJUN.password }))
  must(await joins(after.browser(), await inviteByName(again, circle, 'Kamala'), login))
})

it('what an adult saw for a child has to be seen again', async () => {
  const { meera, child, storyId } = await withAChild(before)
  const { mark } = must(await previewFor(meera.call, child.id, storyId))
  const puts = (world: World) =>
    asks(world, 'PUT', `/children/${child.id}/stories/${storyId}`, before.cookieOf(meera.call), { title: TITLE, mark })
  expect((await puts(after)).status).toBe(409)
  expect((await puts(before)).status).toBe(204)
})

it('no phone is known any more as one that signed in before', async () => {
  await newPerson(before, 'Meera')
  const meera = { email: 'meera@example.com', password: PASSWORD }
  const phone = before.browser()
  must(await phone('signIn', meera))
  must(await phone('signOut', {}))
  const mark = before.cookiesOf(phone)
  expect(mark).not.toBe('')
  for (const world of [before, after]) {
    for (let n = 0; n < 90; n += 1) {
      await world.browser(undefined, `198.51.101.${String(n)}`)('signIn', { ...meera, password: 'wrong-guess' })
    }
  }
  expect((await asks(before, 'POST', '/sessions', mark, meera)).status).toBe(200)
  expect((await asks(after, 'POST', '/sessions', mark, meera)).status).toBe(429)
})

it('nobody loses their way in, not even with only a passkey and a code on paper', async () => {
  const meera = await passkeyPerson(before, 'Meera')
  expect(must(await signInWith(after.browser(), meera.phone)).id).toBe(meera.id)
  const call = after.browser()
  must(await recoverWith(call, meera.recoveryCode))
  expect(must(await seeProfile(call)).id).toBe(meera.id)
})

it('an invitation whose email could only be sent afterwards still opens', async () => {
  const { call } = await newPerson(before, 'Meera')
  const { id: circleId } = must(await startAlone(call, 'Family'))
  before.email.broken = true
  const who = { kind: 'new', name: 'Kamala', callName: 'Kamala', language: 'ta-IN' }
  must(await send(call, 'invite', { circleId, email: 'kamala@example.com', who }))
  await before.settle()
  expect(before.problems.splice(0)).toHaveLength(1)

  await before.db.query("update event set next_try_at = now() - interval '1 minute'")
  await after.tick()
  const [, token = 'none'] = /join#([\w-]+)/.exec(after.email.sent[0]?.text ?? '') ?? []
  must(await seesInvitation(after.browser(), token))
})
