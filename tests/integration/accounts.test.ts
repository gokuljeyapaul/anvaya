import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ARJUN, arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

describe('accounts and circles', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(async () => {
    expect(world.problems).toEqual([])
    await world.close()
  })

  it('signs in again as the same person', async () => {
    const created = must(await world.browser()('signUp', ARJUN))
    const { email, password } = ARJUN

    expect(must(await world.browser()('signIn', { email, password }))).toEqual(created)
  })

  it('leads Google and a password with the same email to one person', async () => {
    const created = must(await world.browser()('signUp', ARJUN))

    expect(must(await world.browser()('finishGoogle', { code: ARJUN.email, state: 'state-1' }))).toEqual(created)
  })

  it('gives the same answer for a wrong password, an unknown email and a taken email', async () => {
    must(await world.browser()('signUp', ARJUN))
    const refused = { ok: false, error: 'wrong_credentials' }
    const visitor = world.browser()

    expect(await visitor('signIn', { email: ARJUN.email, password: 'not-this-one' })).toEqual(refused)
    expect(await visitor('signIn', { email: 'nobody@example.com', password: 'not-this-one' })).toEqual(refused)
    expect(await visitor('signUp', ARJUN)).toEqual(refused)
    expect(await visitor('finishGoogle', { code: ARJUN.email, state: 'forged' })).toEqual(refused)
    expect(await visitor('home', {})).toEqual({ ok: false, error: 'sign_in_required' })
  })

  it('hides a circle from people outside it and from people who were removed', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const stranger = world.browser()
    must(await stranger('signUp', { ...ARJUN, email: 'stranger@example.com' }))
    const hidden = { ok: false, error: 'not_found' }

    expect(await stranger('seeCircle', { circleId: circle.id })).toEqual(hidden)

    await world.db.exec('update circle_member set removed_at = now()')
    expect(await arjun('seeCircle', { circleId: circle.id })).toEqual(hidden)
  })

  it('answers a malformed circle id as if the circle does not exist', async () => {
    const arjun = world.browser()
    must(await arjun('signUp', ARJUN))

    expect(await arjun('seeCircle', { circleId: 'not-an-id' })).toEqual({ ok: false, error: 'not_found' })
  })

  it('leaves nothing behind when starting a circle fails halfway', async () => {
    const arjun = world.browser()
    must(await arjun('signUp', ARJUN))
    await world.db.exec('alter table call_name add constraint broken check (false)')
    const { rows: before } = await world.db.query('select count(*)::int from person')

    const result = await arjun('startCircle', { name: 'X', teller: { name: 'Y', callName: 'Z', language: 'ta-IN' } })

    expect(result).toEqual({ ok: false, error: 'internal' })
    expect((await world.db.query('select * from circle')).rows).toEqual([])
    expect((await world.db.query('select count(*)::int from person')).rows).toEqual(before)
    expect(world.problems.splice(0)).toHaveLength(1)
  })
})
