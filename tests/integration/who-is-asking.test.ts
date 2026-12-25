import { expect, it, vi } from 'vitest'
import { newPerson, PASSWORD, relativeIn, seeProfile } from '../support/circles'
import { createTestDatabase } from '../support/database'
import { arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import { deploysWorkers } from '../support/worker'

/** Only our own cookie says who somebody is. */
vi.setConfig({ testTimeout: 40_000 })
const deploy = deploysWorkers()
const JSON_TYPE = { 'content-type': 'application/json' }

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
