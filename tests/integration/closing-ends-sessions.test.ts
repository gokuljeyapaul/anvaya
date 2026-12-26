import type { Call } from '../../web/src/api/client'
import type { Profile } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PASSWORD, send } from '../support/circles'
import { addPhone, signInWith, SIGNED_OUT, waysIn } from '../support/passkeys'
import { must } from '../support/people'
import {
  disputedPost,
  NOT_FOUND,
  onlyCase,
  openAgain,
  safeFamily,
  seeCases,
  shutDown,
  startAdmin,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

/** Somebody else may have come into an account. Closing it has to put them out for good, and leave a way back for its owner. */
const ARJUN = { email: 'arjun@example.com', password: PASSWORD }
const OTHER = 'filter-coffee-at-six'
let family: SafeFamily
let admins: Awaited<ReturnType<typeof twoAdmins>>
let caseId: string
/** Another phone that is signed in as Arjun. */
let intruder: Call
let expected: number
beforeEach(async () => {
  expected = 0
  family = await safeFamily()
  admins = await twoAdmins(family.world)
  await disputedPost(family)
  caseId = (await onlyCase(admins.first.call)).id
  intruder = await signedIn()
})
afterEach(() => {
  expect(family.world.problems).toHaveLength(expected)
})

async function signedIn(): Promise<Call> {
  const call = family.world.browser()
  must(await call('signIn', ARJUN))
  return call
}
const close = async () => must(await shutDown(admins.first.call, caseId, 'account', 'now'))
const open = async () => must(await openAgain(admins.first.call, caseId, 'account'))
const me = (call: Call) => send<Profile>(call, 'seeProfile', {})
const asksForLink = async () => {
  must(await family.world.browser()('requestPasswordReset', { email: ARJUN.email }))
  await family.world.settle()
  return family.world.signIn.resets.at(-1)?.token ?? ''
}
const useLink = (token: string) => family.world.browser()('finishPasswordReset', { token, password: OTHER })

it('nobody who was signed in before is signed in once the account is open again', async () => {
  await close()
  await open()
  for (const call of [family.arjun.call, intruder]) expect(await me(call)).toMatchObject(SIGNED_OUT)
  must(await me(await signedIn()))
})

it('ends the sessions at once, and not only when it opens again', async () => {
  const ended = vi.spyOn(family.world.signIn, 'endSessions')
  await close()
  expect(ended).toHaveBeenCalledOnce()
})

it('no link for a new password that was sent before, or while it was closed, works afterwards', async () => {
  const before = await asksForLink()
  await close()
  const meanwhile = await asksForLink()
  await open()
  for (const token of [before, meanwhile]) expect(await useLink(token)).toMatchObject({ error: 'link_unusable' })
  must(await useLink(await asksForLink()))
})

it('keeps every way in, and lets its owner in with a passkey too', async () => {
  const { phone } = await addPhone(family.arjun.call, 'Phone', { password: PASSWORD })
  const before = must(await waysIn(family.arjun.call))
  await close()
  expect(await signInWith(family.world.browser(), phone)).toMatchObject({ ok: false })
  await open()
  const call = family.world.browser()
  must(await signInWith(call, phone))
  expect(must(await waysIn(call))).toEqual(before)
})

it('asks its owner to look at the ways in, for 30 days, and nobody else reads of it', async () => {
  expect(must(await me(family.arjun.call))).not.toHaveProperty('openedAgainAt')
  await close()
  await open()
  const call = await signedIn()
  expect(must(await me(call)).openedAgainAt).toEqual(expect.any(String))
  const others = await family.meera.call('seeCircle', { circleId: family.circle.id })
  expect(JSON.stringify(others)).not.toContain('openedAgainAt')
  await family.world.db.query(`update person set opened_again_at = now() - interval '31 days' where id = $1`, [
    family.arjun.id,
  ])
  expect(must(await me(call))).not.toHaveProperty('openedAgainAt')
})

it('is closed also while sessions can’t be ended, and opens only once they are', async () => {
  const down = vi.spyOn(family.world.signIn, 'endSessions').mockRejectedValue(new Error('No answer'))
  await close()
  expected = 1
  expect(await me(intruder)).toMatchObject(SIGNED_OUT)
  expect(await openAgain(admins.first.call, caseId, 'account')).toMatchObject({ error: 'internal_error' })
  expected = 2
  expect((await onlyCase(admins.first.call)).closures).toEqual([{ of: 'account', state: 'for_now' }])
  down.mockRestore()
  await open()
  expect(await me(intruder)).toMatchObject(SIGNED_OUT)
})

it('whoever was just coming in when it closed isn’t in once it is open again', async () => {
  const { signIn } = family.world
  const checks = signIn.signIn.bind(signIn)
  vi.spyOn(signIn, 'signIn').mockImplementationOnce(async (details) => {
    const entered = await checks(details)
    await close()
    await open()
    // Their session was opened a moment too late to be ended with the others.
    return entered && signIn.openSession(entered.loginId)
  })
  const late = family.world.browser()
  expect(await late('signIn', ARJUN)).toMatchObject({ ok: false })
  expect(await me(late)).toMatchObject(SIGNED_OUT)
})

it('ends being an admin as well', async () => {
  const { world, arjun } = family
  const named = [admins.first.id, admins.second.id]
  world.change({ admins: [...named, arjun.id] })
  must(await startAdmin(arjun.call))
  must(await seeCases(arjun.call))
  world.change({ admins: named })
  await close()
  const { rows } = await world.db.query('select 1 from admin_session where person_id = $1', [arjun.id])
  expect(rows).toEqual([])
  await open()
  world.change({ admins: [...named, arjun.id] })
  expect(await seeCases(arjun.call)).toEqual(NOT_FOUND)
})

it('closing a circle signs nobody out', async () => {
  must(await shutDown(admins.first.call, caseId, 'circle', 'now'))
  must(await me(family.arjun.call))
  must(await openAgain(admins.first.call, caseId, 'circle'))
  for (const call of [family.arjun.call, family.meera.call]) must(await me(call))
})
