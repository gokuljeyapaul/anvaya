import { beforeEach, expect, it, vi } from 'vitest'
import { createChild, openView } from '../support/children'
import { PASSWORD, send, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { admin, CHILD, lookAt, NOT_FOUND, onlyCase, picturePost, safeFamily, seeCases } from '../support/safety'
import type { SafeFamily } from '../support/safety'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

let family: SafeFamily
let lakshmi: Someone
beforeEach(async () => {
  family = await safeFamily()
  lakshmi = await admin(family.world)
  must(await seeCases(lakshmi.call))
})

/** Whoever took both cookies from the phone, or found it. */
const withTheirCookies = async (cookie: string) => (await family.world.send('GET', '/admin/cases', { cookie })).status

it('an admin who hands their phone to a child hands over nothing of what waits', async () => {
  await picturePost(family, CHILD)
  await family.world.settle()
  const { id: caseId } = await onlyCase(lakshmi.call)
  const child = must(await createChild(lakshmi.call, must(await startAlone(lakshmi.call, 'Home'))))
  must(await openView(lakshmi.call, child.id))
  expect((await seeCases(lakshmi.call)).ok).toBe(false)
  expect((await lookAt(lakshmi.call, caseId)).ok).toBe(false)
  expect((await send(lakshmi.call, 'lookAtCase', { caseId, mayShowAChild: true })).ok).toBe(false)
})

it('signing out ends being an admin too', async () => {
  const cookies = family.world.cookiesOf(lakshmi.call)
  must(await lakshmi.call('signOut', {}))
  expect(await seeCases(lakshmi.call)).toEqual(NOT_FOUND)
  expect(await withTheirCookies(cookies)).toBe(404)
})

it('signing out every other phone ends it there as well', async () => {
  const cookies = family.world.cookiesOf(lakshmi.call)
  const phone = family.world.browser()
  must(await phone('signIn', { email: 'lakshmi@example.com', password: PASSWORD }))
  must(await send(phone, 'signOutOthers', {}))
  expect(await withTheirCookies(cookies)).toBe(404)
})
