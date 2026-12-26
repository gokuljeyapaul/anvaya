import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { send } from '../support/circles'
import type { Someone } from '../support/circles'
import { appaIn, arjunAsksAppa, must } from '../support/people'
import {
  BAD,
  casesOf,
  decide,
  dispute,
  picturePost,
  postOf,
  report,
  safeFamily,
  twoAdmins,
  WAR,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, seePost } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Attacks on what the repairs of the second round changed. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

describe('what the asker calls somebody greets them on a private link', () => {
  let world: World
  let asked: Awaited<ReturnType<typeof arjunAsksAppa>>
  beforeEach(async () => {
    world = await createWorld()
    asked = await arjunAsksAppa(world)
    await world.settle()
  })
  const callsHim = async (callName: string) => {
    const { arjun, circle } = asked
    must(await send(arjun, 'changeRelationship', { circleId: circle.id, personId: appaIn(circle), callName }))
    await world.settle()
  }
  const greeting = async () => {
    const seen = await world.browser(asked.linkUrl)('seeQuestion', {})
    return seen.ok ? seen.data.tellerName : seen.error
  }

  it('and is looked at too when it is changed after the question was found fine', async () => {
    expect(await greeting()).toBe('Appa')
    await callsHim(`Appa ${BAD}`)
    expect(await greeting()).not.toContain(BAD)
  })

  it('and opens again once it is a kind one (held)', async () => {
    await callsHim(`Appa ${BAD}`)
    await callsHim('Daddy')
    expect(await greeting()).toBe('Daddy')
  })
})

describe('what an admin has answered', () => {
  let family: SafeFamily
  let admins: Awaited<ReturnType<typeof twoAdmins>>
  beforeEach(async () => {
    family = await safeFamily()
    admins = await twoAdmins(family.world)
  })
  afterEach(() => {
    expect(family.world.problems).toEqual([])
  })
  async function decideAll(decision: 'open' | 'closed') {
    for (const found of await casesOf(admins.first.call))
      if (found.decision === 'waiting') must(await decide(admins.first.call, found.id, decision))
    await family.world.settle()
  }
  const isOpen = async (by: Someone, id: string) => !('check' in must(await seePost(by.call, id)))

  it('about a picture stays answered when they later keep other words beside it closed', async () => {
    const { world, arjun, meera } = family
    const { postId } = await picturePost(family, 'Mangoes')
    await world.settle()
    must(await report(meera.call, postOf(postId), 'intimate'))
    await world.settle()
    await decideAll('open')
    expect(await isOpen(arjun, postId)).toBe(true)

    // The look holds the words, their author disputes that, and an admin agrees with the look.
    must(await changePost(arjun.call, postId, { text: WAR }))
    await world.settle()
    must(await dispute(arjun.call, postOf(postId)))
    await world.settle()
    await decideAll('closed')
    expect(await isOpen(arjun, postId)).toBe(false)

    must(await changePost(arjun.call, postId, { text: 'Kind words' }))
    await world.settle()
    // Nobody has said anything new of the picture, which an admin let through.
    expect(await isOpen(arjun, postId)).toBe(true)
  })
})
