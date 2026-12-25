import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ERROR_STATUS } from '@anvaya/shared'
import { newPerson, PASSWORD } from '../support/circles'
import { everything } from '../support/housekeeping'
import { joins } from '../support/invitations'
import { addPassword, changePassword, inviteByName, passkeyPerson, proofBy, WRONG } from '../support/passkeys'
import { arjunStartsACircle, must } from '../support/people'
import { withSupabase } from '../support/with-supabase'
import type { WithSupabase } from '../support/with-supabase'

vi.setConfig({ testTimeout: 30_000 })

/** Supabase ignores or refuses what comes after 72 bytes. A Tamil letter is 3 of them, so 25 are already too many. */
const LONGEST = 'அ'.repeat(24)
const TOO_LONG = `${LONGEST}க`
const REFUSED = { ok: false, error: 'password_too_long' }
const DIYA = { name: 'Diya', email: 'diya@example.com', language: 'ta-IN' } as const

let live: WithSupabase
beforeEach(async () => {
  live = await withSupabase()
})
afterEach(() => {
  expect(live.world.problems).toEqual([])
})

it('a password that is too long is refused plainly wherever one is chosen, and nothing is made or used up', async () => {
  const { world, supabase } = live
  const { arjun, circle } = await arjunStartsACircle(world)
  const [meera, kamala] = [await newPerson(world, 'Meera'), await passkeyPerson(world, 'Kamala')]
  const invitation = await inviteByName(arjun, circle, 'Diya')
  const token = await live.asksForReset(meera.call, 'meera@example.com')
  const [mine, hers] = [{ password: PASSWORD }, await proofBy(kamala, 'add_password')]
  const [asked, kept] = [supabase.asked.length, await everything(world)]

  const password = TOO_LONG
  expect(await world.browser()('signUp', { ...DIYA, password })).toEqual(REFUSED)
  expect(await joins(world.browser(), invitation, { email: DIYA.email, password })).toEqual(REFUSED)
  expect(await meera.call('finishPasswordReset', { token, password })).toEqual(REFUSED)
  expect(await changePassword(meera.call, password, mine)).toEqual(REFUSED)
  expect(await addPassword(kamala.call, { email: DIYA.email, password }, hers)).toEqual(REFUSED)
  expect(supabase.asked.slice(asked)).toEqual([])
  expect(await everything(world)).toEqual(kept)
  expect(ERROR_STATUS).toMatchObject({ password_too_long: 400 })

  // The link still works, and so does the longest there can be.
  must(await meera.call('finishPasswordReset', { token, password: LONGEST }))
  must(await meera.call('signIn', { email: 'meera@example.com', password: LONGEST }))
  must(await joins(world.browser(), invitation, { email: DIYA.email, password: LONGEST }))
})

it('one that is too long is only a wrong one when signing in, and never matches a shorter one', async () => {
  const { world, supabase } = live
  must(await world.browser()('signUp', { ...DIYA, password: LONGEST }))
  const asked = supabase.asked.length
  expect(await world.browser()('signIn', { email: DIYA.email, password: TOO_LONG })).toEqual(WRONG)
  expect(await world.browser()('signIn', { email: 'nobody@example.com', password: TOO_LONG })).toEqual(WRONG)
  expect(supabase.asked.slice(asked)).toEqual([])
  must(await world.browser()('signIn', { email: DIYA.email, password: LONGEST }))
})
