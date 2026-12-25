import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import {
  invitationFor,
  invite,
  leaveCircle,
  membersOf,
  newPerson,
  PASSWORD,
  relativeIn,
  removeMember,
  setRole,
} from '../support/circles'
import type { Someone } from '../support/circles'
import { arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const UNUSABLE = { ok: false, error: 'link_unusable' }

describe('an open invitation ends with the right to invite', () => {
  let world: World
  let arjun: Someone['call']
  let circle: Circle
  let meera: Someone

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle } = await arjunStartsACircle(world))
    meera = await relativeIn(world, circle, 'Meera')
    must(await setRole(arjun, circle, meera.id, 'core'))
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const names = async () => (await membersOf(arjun, circle)).map(({ name }) => name)
  const losing = {
    'leaves the circle': async () => must(await leaveCircle(meera.call, circle)),
    'is removed': async () => must(await removeMember(arjun, circle, meera.id)),
    'is no longer a core member': async () => must(await setRole(arjun, circle, meera.id, 'member')),
    'steps down': async () => must(await setRole(meera.call, circle, meera.id, 'member')),
  }

  it.each(Object.entries(losing))('when the person who sent it %s', async (_how, lose) => {
    must(await invite(meera.call, circle, 'Diya'))
    must(await invite(arjun, circle, 'Kavya'))
    const token = await invitationFor(world, 'Diya')
    await lose()

    const diya = await newPerson(world, 'Diya')
    expect(await world.browser()('seeInvitation', { token })).toEqual(UNUSABLE)
    expect(await diya.call('acceptInvitation', { token })).toEqual(UNUSABLE)
    expect(await world.browser()('join', { token, password: PASSWORD })).toEqual(UNUSABLE)
    expect(await names()).not.toContain('Diya')

    // Someone else's invitation is still good, and so is a fresh one.
    must(await world.browser()('seeInvitation', { token: await invitationFor(world, 'Kavya') }))
    must(await invite(arjun, circle, 'Diya'))
    must(await diya.call('acceptInvitation', { token: await invitationFor(world, 'Diya') }))
    expect(await names()).toContain('Diya')
  })

  it('and stays ended when they get that right back', async () => {
    must(await invite(meera.call, circle, 'Diya'))
    const token = await invitationFor(world, 'Diya')
    must(await setRole(arjun, circle, meera.id, 'member'))
    must(await setRole(arjun, circle, meera.id, 'core'))
    expect(await world.browser()('seeInvitation', { token })).toEqual(UNUSABLE)
  })

  it('but not in another circle they still run', async () => {
    const other = must(await meera.call('startCircle', { name: 'Cousins' }))
    must(await invite(meera.call, other, 'Diya'))
    must(await leaveCircle(meera.call, circle))
    must(await world.browser()('seeInvitation', { token: await invitationFor(world, 'Diya') }))
  })

  it('and changes nothing for someone who already accepted', async () => {
    must(await invite(meera.call, circle, 'Diya'))
    const diya = await newPerson(world, 'Diya')
    must(await diya.call('acceptInvitation', { token: await invitationFor(world, 'Diya') }))
    must(await removeMember(arjun, circle, meera.id))
    expect(await names()).toContain('Diya')
    expect(await membersOf(diya.call, circle)).not.toEqual([])
  })
})
