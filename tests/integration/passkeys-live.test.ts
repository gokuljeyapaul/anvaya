import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD } from '../support/circles'
import { must } from '../support/people'
import { addPassword, addPhone, closeWithPasskey, passkeyPerson, proofBy, signInWith, WRONG } from '../support/passkeys'
import type { PasskeyPerson } from '../support/passkeys'
import { signsInWithSupabase } from '../support/supabase'
import type { OurSignIn } from '../support/supabase'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

const MEERA = { email: 'meera@example.com', password: PASSWORD }

/** With our real sign-in code. Supabase only ever hears about passwords. */
describe('passkeys while Supabase looks after passwords', () => {
  let our: OurSignIn
  let world: World
  let meera: PasskeyPerson

  beforeEach(async () => {
    our = await signsInWithSupabase()
    world = await createWorld({ db: our.db, database: our.database, signIn: our.signIn })
    meera = await passkeyPerson(world, 'Meera')
  })

  it('works without asking Supabase anything, so also while it is down', async () => {
    our.supabase.answer = () => new Response(null, { status: 503 })
    const call = world.browser()
    must(await signInWith(call, meera.phone))
    must(await atHome(call))
    await addPhone(call, 'Tablet', await proofBy(meera, 'add_passkey'))
    must(await call('signOut', {}))
    expect(our.supabase.asked).toEqual([])
    expect(our.supabase.logins).toEqual([])
    expect(world.problems).toEqual([])
  })

  it('gives a password to the same person, under the number they already have', async () => {
    const { rows } = await our.db.query<{ id: string }>('select login_id as id from person')
    must(await addPassword(meera.call, MEERA, await proofBy(meera, 'add_password')))
    expect(our.supabase.logins.map(({ id }) => id)).toEqual(rows.map(({ id }) => id))
    expect(must(await world.browser()('signIn', MEERA)).id).toBe(meera.id)
    must(await signInWith(world.browser(), meera.phone))
  })

  it('leaves things as they were when Supabase is down just then', async () => {
    const proof = await proofBy(meera, 'add_password')
    our.supabase.answer = () => new Response(null, { status: 503 })
    expect(await addPassword(meera.call, MEERA, proof)).toEqual({ ok: false, error: 'internal' })
    our.supabase.answer = null
    must(await addPassword(meera.call, MEERA, await proofBy(meera, 'add_password')))
  })

  it('closes an account Supabase never knew, and one it did', async () => {
    must(await closeWithPasskey(meera.call, (await proofBy(meera, 'close_account')).passkey))
    await world.settle()
    expect(await signInWith(world.browser(), meera.phone)).toEqual(WRONG)

    const kamala = await passkeyPerson(world, 'Kamala')
    const login = { email: 'kamala@example.com', password: PASSWORD }
    must(await addPassword(kamala.call, login, await proofBy(kamala, 'add_password')))
    must(await closeWithPasskey(kamala.call, (await proofBy(kamala, 'close_account')).passkey))
    await world.settle()
    expect(our.supabase.logins).toEqual([])
    expect((await our.db.query('select 1 from session')).rows).toEqual([])
    expect(world.problems).toEqual([])
  })

  it('a new password by email never reaches an account that has none', async () => {
    must(await world.browser()('requestPasswordReset', { email: MEERA.email }))
    await world.settle()
    expect(our.resets).toEqual([])
    must(await atHome(meera.call))
  })
})
