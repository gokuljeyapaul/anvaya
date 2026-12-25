import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ARJUN, arjunStartsACircle, FAMILY, must } from '../support/people'
import { passkeyPerson } from '../support/passkeys'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

describe('1. Start a circle', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('1.1 Arjun can start with a passkey and only his name, with Google, or with an email and password.', async () => {
    const { call: withPasskey } = await passkeyPerson(world, 'Arjun')
    expect(must(await withPasskey('startCircle', FAMILY)).name).toBe('Raman family')

    const withPassword = world.browser()
    must(await withPassword('signUp', ARJUN))
    expect(must(await withPassword('startCircle', FAMILY)).name).toBe('Raman family')

    const withGoogle = world.browser()
    expect(must(await withGoogle('startGoogle', {})).url).toContain('google')
    must(await withGoogle('finishGoogle', { code: 'someone-else@example.com', state: 'state-1' }))
    expect(must(await withGoogle('startCircle', FAMILY)).name).toBe('Raman family')
  })

  it('1.2 Appa exists in the circle before he has any login.', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)

    const seen = must(await arjun('seeCircle', { circleId: circle.id }))

    expect(seen).toEqual(circle)
    expect(seen.members).toEqual([
      expect.objectContaining({ name: 'Arjun', role: 'core', joined: true, callName: null }),
      expect.objectContaining({ name: 'Raman', role: 'member', joined: false, callName: 'Appa', language: 'ta-IN' }),
    ])
  })
})
