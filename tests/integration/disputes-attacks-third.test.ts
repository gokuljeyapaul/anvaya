import type { Circle, Thread } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { send } from '../support/circles'
import type { Someone } from '../support/circles'
import { seeThread } from '../support/conversations'
import { appaIn, arjunAsksAppa, arjunStartsACircle, ask, must } from '../support/people'
import {
  BAD,
  casesOf,
  decide,
  dispute,
  holdBack,
  onlyCase,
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

describe('what somebody is called beside a question that an admin let through', () => {
  let world: World
  let arjun: Call
  let circle: Circle
  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle } = await arjunStartsACircle(world))
  })
  const asksAppa = async (text: string) => {
    const question = { kind: 'text' as const, text }
    const { thread } = must(
      await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: true }),
    )
    return thread
  }
  const calls = (callName: string) =>
    send(arjun, 'changeRelationship', { circleId: circle.id, personId: appaIn(circle), callName })
  const seen = async (thread: Thread) => {
    await world.tick()
    await world.settle()
    return must(await seeThread(arjun, thread)).turns[0]
  }

  it('keeps it closed while it is unkind, and the admin’s word about the question still stands', async () => {
    const thread = await asksAppa(WAR)
    const { first } = await twoAdmins(world)
    must(await calls(`Appa ${BAD}`))
    const id = (await seen(thread))?.id ?? ''
    must(await dispute(arjun, { kind: 'turn', id }))
    must(await decide(first.call, (await onlyCase(first.call)).id, 'open'))
    expect(await seen(thread)).toHaveProperty('check')

    must(await calls('Daddy'))
    expect(await seen(thread)).not.toHaveProperty('check')
    must(await calls(`Appa ${BAD}`))
    expect(await seen(thread)).toHaveProperty('check')
    expect(world.problems).toEqual([])
  })

  it('is looked at again when it changes during the first look', async () => {
    const release = holdBack({ world })
    const thread = await asksAppa('What did you see?')
    must(await calls(`Appa ${BAD}`))
    release()
    expect(await seen(thread)).toMatchObject({ check: { status: 'held' } })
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
