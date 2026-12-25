import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { V1 } from '../support/api'
import { handedOver, removeChild, seeShelf, seeStories, seeStory, TITLE, VIEW_OPEN } from '../support/children'
import { leaveView, startLeaving, withAChild, seeView } from '../support/children'
import { membersOf, PASSWORD } from '../support/circles'
import { seeCircles } from '../support/home'
import { accepts, declines, joins, seesInvitation } from '../support/invitations'
import { inviteByName, SIGNED_OUT, startJoin } from '../support/passkeys'
import { must } from '../support/people'
import { expectProblem } from '../support/problems'
import { answerTo, everythingIn } from '../support/requests'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let world: World
beforeEach(async () => {
  // Nobody sends email, so whoever invites gets the link.
  world = await createWorld({ email: null })
})

describe('handing the phone over', () => {
  it('is 201, and says where the child’s part is, which that phone can then open', async () => {
    const { meera, child } = await withAChild(world)
    const response = await answerTo(world, meera.call, 'openChildView', { childId: child.id })
    const asked = `https://api.anvaya.test${V1}/child-sessions`
    const { pathname } = new URL(response.headers.get('location') ?? '/nowhere', asked)
    expect([response.status, pathname]).toEqual([201, `${V1}/child-sessions/current`])
    // Whoever holds the phone reads this too, so it is no more than the child is shown.
    expect(await response.json()).toEqual({ name: child.name })
    expect(must(await seeView(meera.call))).toEqual({ name: child.name })
  })

  it('says the same about somebody else’s child as about none, and changes nothing on that phone', async () => {
    const { arjun, child } = await withAChild(world)
    const hears = async (childId: string) => {
      const response = await answerTo(world, arjun.call, 'openChildView', { childId })
      await expectProblem(response, 404, 'not_found')
      return everythingIn(response)
    }
    const nobodys = await hears(crypto.randomUUID())
    expect(await hears(child.id)).toEqual(nobodys)
    expect(await hears('not-an-id')).toEqual(nobodys)
    must(await seeCircles(arjun.call))
  })
})

it('looking at a story first is 201, has no address, and puts nothing on the shelf', async () => {
  const { meera, child, storyId } = await withAChild(world)
  const response = await answerTo(world, meera.call, 'previewForChild', {
    childId: child.id,
    turnId: storyId,
    title: TITLE,
  })
  expect([response.status, response.headers.has('location')]).toEqual([201, false])
  expect(must(await seeShelf(meera.call, child.id))).toEqual({ items: [], next: null })
})

describe('what is only for a child’s phone', () => {
  const allFive = (call: Call, storyId: string) =>
    Promise.all([
      seeView(call),
      seeStories(call),
      seeStory(call, storyId),
      startLeaving(call),
      leaveView(call, { password: PASSWORD }),
    ])

  it('is closed to everybody else, signed in or not', async () => {
    const { arjun, storyId } = await handedOver(world)
    for (const call of [arjun.call, world.browser()]) {
      expect(await allFive(call, storyId)).toEqual(Array.from({ length: 5 }, () => SIGNED_OUT))
    }
  })

  it('closes, all of it, when the profile goes', async () => {
    const { phone, child, storyId } = await handedOver(world)
    const elsewhere = world.browser()
    must(await elsewhere('signIn', { email: 'meera@example.com', password: PASSWORD }))
    must(await removeChild(elsewhere, child.id))
    expect(await allFive(phone, storyId)).toEqual(Array.from({ length: 5 }, () => SIGNED_OUT))
  })
})

it('an invitation opened on a child’s phone is neither shown nor used, good or not', async () => {
  const { arjun, circle, phone } = await handedOver(world)
  const token = await inviteByName(arjun.call, circle, 'Kamala')
  for (const secret of [token, 'x'.repeat(token.length)]) {
    expect(await seesInvitation(phone, secret)).toEqual(VIEW_OPEN)
    expect(await joins(phone, secret, { email: 'kamala@example.com', password: PASSWORD })).toEqual(VIEW_OPEN)
    expect(await startJoin(phone, secret)).toEqual(VIEW_OPEN)
    expect(await accepts(phone, secret)).toEqual(VIEW_OPEN)
    expect(await declines(phone, secret)).toEqual(VIEW_OPEN)
  }
  must(await seeView(phone))
  // It still works for whoever it is for.
  expect(must(await seesInvitation(world.browser(), token)).name).toBe('Kamala')
  expect((await membersOf(arjun.call, circle)).map(({ name }) => name)).not.toContain('Kamala')
})
