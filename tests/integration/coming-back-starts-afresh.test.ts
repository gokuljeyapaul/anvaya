import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD } from '../support/circles'
import type { Someone } from '../support/circles'
import { TOO_MANY } from '../support/new-accounts'
import { newRecoveryCode, recoverWith, startPasskey } from '../support/passkeys'
import { must } from '../support/people'
import { NEW_PASSWORD, withSupabase } from '../support/with-supabase'
import type { WithSupabase } from '../support/with-supabase'

vi.setConfig({ testTimeout: 30_000 })

const MEERA = { email: 'meera@example.com', password: PASSWORD }
const DIYA = { email: 'diya@example.com', password: PASSWORD }

let live: WithSupabase
let meera: Someone
beforeEach(async () => {
  live = await withSupabase()
  meera = await newPerson(live.world, 'Meera')
})
afterEach(() => {
  expect(live.world.problems).toEqual([])
})

async function wrongUntilStopped(attempt: (password: string) => Promise<unknown>): Promise<void> {
  for (let n = 0; n < 10; n += 1) await attempt(`wrong-guess-${String(n)}`)
  expect(await attempt(PASSWORD)).toEqual(TOO_MANY)
}
/** By somebody who has an open session of hers, and wants to keep her from changing anything. */
const usesUpHerProofs = (call: Call) => wrongUntilStopped((password) => startPasskey(call, { password }))
const guessesHere = (call: Call) => wrongUntilStopped((password) => call('signIn', { ...MEERA, password }))

describe('whoever comes back with a new password from their inbox', () => {
  it('can prove who they are again, whatever a thief tried on an open phone', async () => {
    const thief = live.world.browser()
    must(await thief('signIn', MEERA))
    await usesUpHerProofs(thief)
    await live.resets(meera.call, MEERA.email)
    must(await meera.call('signIn', { ...MEERA, password: NEW_PASSWORD }))
    must(await startPasskey(meera.call, { password: NEW_PASSWORD }))
  })

  it('gets in on the family’s phone, where somebody had tried too often', async () => {
    const shared = live.world.browser()
    await newPerson(live.world, 'Diya')
    for (const login of [DIYA, MEERA]) must(await shared('signIn', login))
    must(await shared('signOut', {}))
    await guessesHere(shared)
    await live.resets(shared, MEERA.email)
    expect(must(await shared('signIn', { ...MEERA, password: NEW_PASSWORD })).id).toBe(meera.id)
  })
})

describe('whoever comes back with a recovery code', () => {
  let recoveryCode: string
  beforeEach(async () => {
    ;({ recoveryCode } = must(await newRecoveryCode(meera.call, { password: PASSWORD })))
  })

  it('can prove who they are again, whatever a thief tried on an open phone', async () => {
    await usesUpHerProofs(meera.call)
    const call = live.world.browser()
    must(await recoverWith(call, recoveryCode))
    must(await startPasskey(call, { password: PASSWORD }))
  })

  it('can sign in with their password on the phone where somebody had tried too often', async () => {
    must(await meera.call('signIn', MEERA))
    must(await meera.call('signOut', {}))
    await guessesHere(meera.call)
    must(await recoverWith(meera.call, recoveryCode))
    must(await meera.call('signOut', {}))
    must(await meera.call('signIn', MEERA))
  })
})
