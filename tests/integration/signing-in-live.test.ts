import { expect, it } from 'vitest'
import { PASSWORD, newPerson } from '../support/circles'
import { ARJUN, must } from '../support/people'
import { signsInWithSupabase, SUPABASE, SUPABASE_TOKEN } from '../support/supabase'
import { createWorld } from '../support/world'

const MEERA = { email: 'meera@example.com', password: PASSWORD }

async function live() {
  const our = await signsInWithSupabase()
  return { our, world: await createWorld({ db: our.db, database: our.database, signIn: our.signIn }) }
}

it('someone signs up, comes back, and signs out, and never holds anything of Supabase', async () => {
  const { our, world } = await live()
  const { call } = await newPerson(world, 'Meera')
  const phone = world.browser()
  expect(must(await phone('signIn', MEERA)).name).toBe('Meera')
  for (const browser of [call, phone]) {
    const cookie = world.cookieOf(browser)
    for (const word of [SUPABASE_TOKEN, SUPABASE.secretKey, 'sb_']) expect(cookie).not.toContain(word)
  }
  must(await phone('signOut', {}))
  expect((await phone('home', {})).ok).toBe(false)
  must(await call('home', {}))
  expect(await phone('signIn', { ...MEERA, password: 'something-else' })).toEqual({
    ok: false,
    error: 'wrong_credentials',
  })

  must(await phone('requestPasswordReset', { email: MEERA.email }))
  await world.settle()
  const token = our.resets[0]?.linkUrl.split('#')[1] ?? ''
  must(await phone('finishPasswordReset', { token, password: 'jasmine-by-the-well' }))
  expect((await call('home', {})).ok).toBe(false)
  must(await phone('signIn', { ...MEERA, password: 'jasmine-by-the-well' }))
  expect(world.problems).toEqual([])
})

it('Google says it is not ready yet, and nothing goes wrong', async () => {
  const { our, world } = await live()
  const NOT_READY = { ok: false, error: 'not_ready' }
  expect(await world.browser()('startGoogle', {})).toEqual(NOT_READY)
  expect(await world.browser()('finishGoogle', { code: 'made-up', state: 'made-up' })).toEqual(NOT_READY)
  expect(our.supabase.asked).toEqual([])
  expect(world.problems).toEqual([])
})

it('is told that something went wrong, not that the password was, when Supabase is down', async () => {
  const { our, world } = await live()
  await newPerson(world, 'Meera')
  our.supabase.answer = () => new Response(null, { status: 503 })
  expect(await world.browser()('signIn', MEERA)).toEqual({ ok: false, error: 'internal' })
  expect(await world.browser()('signUp', { ...ARJUN })).toEqual({ ok: false, error: 'internal' })
  our.supabase.answer = null
  must(await world.browser()('signUp', ARJUN))
})

it('leaves no login behind when the person could not be saved, so signing up can be tried again', async () => {
  const { our, world } = await live()
  await our.db.exec(`create function no_room() returns trigger language plpgsql as $$ begin raise 'No room'; end $$;
    create trigger no_room before insert on person execute function no_room()`)
  expect(await world.browser()('signUp', ARJUN)).toEqual({ ok: false, error: 'internal' })
  await world.settle()
  expect(our.supabase.logins).toEqual([])
  expect((await our.db.query('select 1 from session')).rows).toEqual([])

  await our.db.exec('drop trigger no_room on person')
  expect(must(await world.browser()('signUp', ARJUN)).name).toBe('Arjun')
})
