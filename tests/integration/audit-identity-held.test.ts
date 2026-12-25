import { contract } from '@anvaya/shared'
import { expect, it, vi } from 'vitest'
import { newPerson, PASSWORD, relativeIn, seeProfile } from '../support/circles'
import { handedOver, removeChild } from '../support/children'
import { joins } from '../support/invitations'
import {
  finishPasskey,
  finishRecovery,
  finishSignIn,
  inviteByName,
  passkeyPerson,
  proofBy,
  startAccount,
  startPasskey,
  startProof,
  startRecovery,
  startSignIn,
  WRONG,
} from '../support/passkeys'
import { arjunAsksAppa, arjunStartsACircle, must } from '../support/people'
import { newPhone } from '../support/software-passkey'
import { linkTokenIn } from '../support/browser'
import { createTestDatabase } from '../support/database'
import { createWorld } from '../support/world'
import { deploysWorkers } from '../support/worker'

/** Security review. What was attacked and held, and one thing that works today, marked ATTACK. */
vi.setConfig({ testTimeout: 40_000 })
const deploy = deploysWorkers()
const JSON_TYPE = { 'content-type': 'application/json' }

it('ATTACK: a stolen cookie is enough to close a whole family’s circle, with no proof', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const cookie = world.cookieOf(arjun)
  const seen = (await (await world.send('GET', `/circles/${circle.id}`, { cookie })).json()) as { name: string }
  const body = JSON.stringify({ name: seen.name })
  const closed = await world.send('POST', `/circles/${circle.id}/closure`, { cookie, ...JSON_TYPE }, body)
  expect(closed.status).toBe(204)
})

it('nothing a client says changes who it is', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const meera = await relativeIn(world, circle, 'Meera')
  const stranger = await newPerson(world, 'Diya')
  const arjunId = must(await seeProfile(arjun)).id
  const cookie = world.cookieOf(stranger.call)
  const claims = {
    'x-user-id': arjunId,
    'x-person-id': arjunId,
    authorization: `Bearer ${arjunId}`,
    'x-forwarded-user': arjunId,
    'x-http-method-override': 'DELETE',
  }
  const me = (await (await world.send('GET', `/me?personId=${arjunId}`, { cookie, ...claims })).json()) as object
  expect(me).toMatchObject({ id: stranger.id })
  // The address was checked, so the body can't name another circle or person.
  const own = must(await stranger.call('startCircle', { name: 'Mine' }))
  const body = JSON.stringify({ circleId: circle.id, personId: meera.id, callerId: arjunId, name: 'Taken over' })
  await world.send('PATCH', `/circles/${own.id}`, { cookie, ...JSON_TYPE }, body)
  expect(must(await arjun('seeCircle', { circleId: circle.id })).name).not.toBe('Taken over')
  expect(
    (
      await world.send(
        'PATCH',
        `/circles/${circle.id}`,
        { cookie, ...JSON_TYPE },
        `{"circleId":"${own.id}","name":"Taken over"}`,
      )
    ).status,
  ).toBe(404)
  for (const path of [`/circles/${circle.id}%2F..%2F${own.id}`, `/circles/${own.id}/../${circle.id}`]) {
    expect((await world.send('GET', path, { cookie })).status, path).toBeGreaterThanOrEqual(400)
  }
})

it('a cookie a stranger chose is never taken over by somebody who signs in, and ends with sign-out', async () => {
  const world = await createWorld()
  await newPerson(world, 'Meera')
  const login = JSON.stringify({ email: 'meera@example.com', password: PASSWORD })
  const planted = '__Host-session=chosen-by-a-stranger-1234567890'
  const entered = await world.send('POST', '/sessions', { cookie: planted, ...JSON_TYPE }, login)
  const set = entered.headers.get('set-cookie') ?? ''
  expect(set).toMatch(/HttpOnly/)
  expect(set).toMatch(/Secure/)
  expect(set).toMatch(/SameSite=Lax/)
  expect(set).not.toContain('chosen-by-a-stranger')
  expect((await world.send('GET', '/me', { cookie: planted })).status).toBe(401)
  const [cookie = ''] = set.split(';')
  expect((await world.send('GET', '/me', { cookie })).status).toBe(200)
  await world.send('DELETE', '/sessions/current', { cookie })
  expect((await world.send('GET', '/me', { cookie })).status).toBe(401)
})

it('what one person or purpose was asked to sign is no good for another', async () => {
  const world = await createWorld()
  const [meera, thief] = [await passkeyPerson(world, 'Meera'), await passkeyPerson(world, 'Diya')]
  // The thief's own signature, for a change to Meera's account.
  const asked = must(await startProof(meera.call, 'add_passkey'))
  expect(await startPasskey(meera.call, { passkey: await thief.phone.get(asked.options) })).toEqual(WRONG)
  // Meera's signature for signing in, used as a proof, and the other way round.
  const entering = must(await startSignIn(thief.call))
  expect(await startPasskey(meera.call, { passkey: await meera.phone.get(entering.options) })).toEqual(WRONG)
  const proof = await proofBy(meera, 'new_recovery_code')
  expect(await finishSignIn(world.browser(), proof.passkey)).toEqual(WRONG)
  // A new passkey that the thief was allowed to add, put on Meera's account, or on nobody's.
  const phone = newPhone()
  const adding = must(await startPasskey(thief.call, await proofBy(thief, 'add_passkey')))
  expect(await finishPasskey(meera.call, 'Mine', await phone.create(adding.options))).toEqual(WRONG)
  const opening = must(await startAccount(world.browser(), 'X'))
  expect(await finishPasskey(meera.call, 'Mine', await newPhone().create(opening.options))).toEqual(WRONG)
  const coming = must(await startRecovery(world.browser(), thief.recoveryCode))
  expect(await finishRecovery(world.browser(), meera.recoveryCode, await newPhone().create(coming.options))).toEqual(
    WRONG,
  )
})

it('one answer, one code and one invitation each work for exactly one of many at once', async () => {
  const world = await createWorld()
  const meera = await passkeyPerson(world, 'Meera')
  const answer = await meera.phone.get(must(await startSignIn(meera.call)).options)
  const entered = await Promise.all(Array.from({ length: 8 }, () => finishSignIn(world.browser(), answer)))
  expect(entered.filter(({ ok }) => ok)).toHaveLength(1)

  const phones = []
  for (let n = 0; n < 5; n += 1) {
    phones.push(await newPhone().create(must(await startRecovery(world.browser(), meera.recoveryCode)).options))
  }
  const back = await Promise.all(phones.map((one) => finishRecovery(world.browser(), meera.recoveryCode, one)))
  expect(back.filter(({ ok }) => ok)).toHaveLength(1)

  const { arjun, circle } = await arjunStartsACircle(world)
  const token = await inviteByName(arjun, circle, 'Kamala')
  const joined = await Promise.all(
    Array.from({ length: 6 }, (_, n) =>
      joins(world.browser(), token, { email: `k${String(n)}@example.com`, password: PASSWORD }),
    ),
  )
  expect(joined.filter(({ ok }) => ok)).toHaveLength(1)
})

it('a phone in a child’s hand can do its five things, and no request of the contract gives the adult back', async () => {
  const world = await createWorld()
  const family = await handedOver(world)
  const cookie = world.cookieOf(family.phone)
  const { linkUrl } = await arjunAsksAppa({ browser: () => world.browser() }).catch(() => ({ linkUrl: '' }))
  const token = await inviteByName(family.arjun.call, family.circle, 'Kamala')
  const extra = { 'x-anvaya-invitation': token, ...(linkUrl === '' ? {} : { 'x-anvaya-link': linkTokenIn(linkUrl) }) }
  for (const [name, { method, path, access }] of Object.entries(contract)) {
    if (access.who === 'child_view') continue
    const at = path.replaceAll(/:\w+/g, family.child.id)
    const answer = await world.send(method, at, { cookie, ...JSON_TYPE, ...extra }, method === 'GET' ? '' : '{}')
    expect(((await answer.json()) as { code?: string }).code ?? answer.status, name).toMatch(/child_view_open/)
    expect(answer.headers.get('set-cookie'), name).toBeNull()
  }
  // The profile goes: the phone is signed out, also after the nightly clean-up, and is never the adult's again.
  const elsewhere = world.browser()
  must(await elsewhere('signIn', { email: 'meera@example.com', password: PASSWORD }))
  must(await removeChild(elsewhere, family.child.id))
  await world.cleanUp()
  expect((await world.send('GET', '/me', { cookie })).status).toBe(401)
})

it('another website can neither change nor read anything, and no answer may be kept', async () => {
  const live = await deploy()
  const { call } = await newPerson(live, 'Meera')
  expect(must(await seeProfile(call)).name).toBe('Meera')
  for (const origin of ['https://evil.example', 'https://dabll.ing', 'null', 'https://anvaya.test.evil.example']) {
    const seen = await live.visit('/api/v1/me', { headers: { origin } })
    expect([...seen.headers.keys()].filter((name) => name.startsWith('access-control'))).toEqual([])
    expect(seen.headers.get('cache-control')).toBe('no-store')
    const before = await live.visit('/api/v1/me', { method: 'OPTIONS', headers: { origin } })
    expect(before.headers.get('access-control-allow-origin')).toBeNull()
    const made = await live.visit('/api/v1/accounts', {
      method: 'POST',
      headers: { origin, 'content-type': 'text/plain' },
      body: '{}',
    })
    expect(made.status).toBe(403)
  }
  const page = await live.visit('/join')
  expect(page.headers.get('content-security-policy')).not.toContain('unsafe-inline')
  expect(page.headers.get('referrer-policy')).toBe('no-referrer')
})

it('somebody with the public key of Supabase, and the Data API switched on, reads and writes nothing', async () => {
  const db = await createTestDatabase()
  const world = await createWorld({ db })
  await arjunStartsACircle(world)
  // What Supabase gives this role by itself.
  await db.exec(
    'create role anon nologin; grant usage on schema public to anon; grant all on all tables in schema public to anon',
  )
  const { rows: tables } = await db.query<{ name: string }>(
    "select tablename as name from pg_tables where schemaname = 'public'",
  )
  expect(tables.length).toBeGreaterThan(30)
  await db.exec('set role anon')
  for (const { name } of tables) {
    expect((await db.query(`select 1 from "${name}"`)).rows, name).toEqual([])
    expect((await db.query(`delete from "${name}" returning 1`)).rows, name).toEqual([])
  }
  await expect(db.query("insert into person (name, language) values ('X', 'en-IN')")).rejects.toThrow(/row-level/)
  await expect(db.query("insert into session (token_hash, login_id) values ('x', gen_random_uuid())")).rejects.toThrow(
    /row-level/,
  )
  await db.exec('reset role')
})
