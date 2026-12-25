import { readFile } from 'node:fs/promises'
import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { testApp } from '../support/api'
import { newPerson, PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { everything } from '../support/housekeeping'
import { watchTerminal } from '../support/local'
import { must } from '../support/people'
import { addPassword, newRecoveryCode, passkeyPerson, startPasskey, WRONG } from '../support/passkeys'
import type { Proof } from '../support/passkeys'
import { expectProblem } from '../support/problems'
import { openProviders } from '../support/providers'
import { signsInWithSupabase } from '../support/supabase'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })
const open = openProviders()

describe('signing in with Google', () => {
  it.each(['/sessions/google', '/sessions/google/options'])('%s is like any address that isn’t there', async (path) => {
    const { send } = testApp()
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
      await expectProblem(await send(method, path, method === 'GET' ? undefined : {}), 404, 'not_found')
    }
  })

  it('is in neither the contract nor openapi.json', async () => {
    const all = Object.entries<Endpoint>(contract)
    const named = all.filter((one) => /google/i.test(JSON.stringify(one))).map(([name]) => name)
    expect(named).toEqual([])
    expect(await readFile(new URL('../../docs/openapi.json', import.meta.url), 'utf8')).not.toMatch(/google/i)
  })
})

it.each(['google', 'facebook'])('an account Supabase has from %s opens nothing here', async (from) => {
  const our = await signsInWithSupabase()
  const world = await createWorld({ db: our.db, database: our.database, signIn: our.signIn })
  const login = { email: 'kavya@example.com', password: PASSWORD }
  our.supabase.logins.push({ ...login, id: crypto.randomUUID(), from })
  expect(await world.browser()('signIn', login)).toEqual(WRONG)
  // Not even with a new password.
  must(await world.browser()('requestPasswordReset', { email: login.email }))
  await world.settle()
  const password = 'jasmine-by-the-well'
  const token = our.resets[0]?.linkUrl.split('#')[1]
  if (token !== undefined) await our.signIn.finishPasswordReset({ token, password })
  expect(await world.browser()('signIn', { ...login, password })).toEqual(WRONG)
  for (const table of ['session', 'person']) expect((await our.db.query(`select 1 from ${table}`)).rows).toEqual([])
  expect(world.problems).toEqual([])
})

// A folder on the build machine may still hold one, from when somebody tried Google there.
describe('an account with an email, but neither a password nor a passkey', () => {
  const EMAIL = 'kavya@example.com'
  let world: World
  let kavya: Call
  let meera: Call

  beforeEach(async () => {
    watchTerminal()
    const { signIn, database } = await open({ DATABASE: 'memory', FILES: 'memory', SIGN_IN: 'rehearsal' })
    world = await createWorld({ signIn })
    const made = await passkeyPerson(world, 'Kavya')
    await world.db.query('delete from passkey where person_id = $1', [made.id])
    const { rows } = await world.db.query<{ login: string }>('select login_id as login from person where id = $1', [
      made.id,
    ])
    await database.query('alter table rehearsal.login alter password_hash drop not null')
    await database.query('insert into rehearsal.login (id, email, password_hash) values ($1, $2, null)', [
      rows[0]?.login,
      EMAIL,
    ])
    kavya = made.call
    meera = (await newPerson(world, 'Meera')).call
  })

  it('is not closed by whoever knows the email', async () => {
    const before = await everything(world)
    const refused = await closeAccount(kavya, { email: EMAIL })
    expect(refused.ok).toBe(false)
    expect(await everything(world)).toEqual(before)
    // Nothing gives away that she has no password.
    expect(refused).toEqual(await closeAccount(meera, { email: 'meera@example.com' }))
  })

  it('is refused like anybody with a wrong password', async () => {
    for (const call of [kavya, meera]) {
      for (const password of [EMAIL, 'not-this-one']) expect(await closeAccount(call, { password })).toEqual(WRONG)
    }
  })

  it('is not changed by whoever knows the email', async () => {
    const before = await everything(world)
    const login = { email: EMAIL, password: PASSWORD }
    const changes: ((call: Call, proof: Proof) => Promise<unknown>)[] = [
      startPasskey,
      newRecoveryCode,
      (call, proof) => addPassword(call, login, proof),
    ]
    for (const change of changes) {
      const byEmail = { email: EMAIL } as unknown as Proof
      expect(await change(kavya, byEmail)).toMatchObject({ ok: false })
      expect(await change(kavya, byEmail)).toEqual(await change(meera, byEmail))
      expect(await change(kavya, { password: EMAIL })).toEqual(WRONG)
    }
    expect(await everything(world)).toEqual(before)
    must(await atHome(kavya))
  })
})
