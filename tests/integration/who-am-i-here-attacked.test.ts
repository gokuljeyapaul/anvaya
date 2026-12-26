import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { NOTHING, watches } from '../support/calm'
import { openView, removeChild, VIEW_OPEN } from '../support/children'
import { leaveCircle, membersOf, newPerson, removeMember } from '../support/circles'
import {
  allowChild,
  askParent,
  childrenIn,
  circlesOf,
  becomeParent,
  keepChildOut,
  keepOutChildren,
  parentRequests,
  seeParents,
  stepBack,
  takeBackAsking,
  twoCircles,
} from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { NOT_FOUND } from '../support/safety'
import { childs, members, removeMyTag, seeMyTag, setMyTag, tagSeen, takeOutTag } from '../support/tags'
import { joins } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: TwoCircles
beforeEach(async () => {
  family = await twoCircles()
})

/** All that there is, as somebody who isn't a parent would try it. */
const everything = ({ child, circle, arjun, meera }: TwoCircles): Record<string, (call: Call) => Promise<unknown>> => ({
  seeMyTag: (call) => seeMyTag(call, circle),
  setMyTag: (call) => setMyTag(call, circle, { words: 'Me' }),
  removeMyTag: (call) => removeMyTag(call, circle),
  takeOutTag: (call) => takeOutTag(call, circle, arjun.id),
  seeCircleChildren: (call) => childrenIn(call, circle),
  seeChildCircles: (call) => circlesOf(call, child.id),
  allowChild: (call) => allowChild(call, child.id, circle),
  keepChildOut: (call) => keepChildOut(call, child.id, circle),
  seeParents: (call) => seeParents(call, child.id),
  askParent: (call) => askParent(call, child.id, meera),
  takeBackAsking: (call) => takeBackAsking(call, child.id, meera),
  becomeParent: (call) => becomeParent(call, child.id),
  stepBack: (call) => stepBack(call, child.id),
})

describe('nobody else gets anywhere', () => {
  it('not somebody from another circle, and not signed out', async () => {
    const stranger = await newPerson(family.world, 'Stranger')
    for (const [name, asks] of Object.entries(everything(family))) {
      expect([name, await asks(stranger.call)]).toEqual([name, NOT_FOUND])
      expect([name, await asks(family.world.browser())]).toEqual([name, { ok: false, error: 'sign_in_required' }])
    }
    expect(must(await parentRequests(stranger.call)).items).toEqual([])
  })

  it('not a phone in the child’s hand', async () => {
    const { meera, child } = family
    must(await openView(meera.call, child.id))
    for (const [name, asks] of Object.entries(everything(family))) {
      expect([name, await asks(meera.call)]).toEqual([name, VIEW_OPEN])
    }
  })

  it('not somebody who was taken out, whose tag has gone and doesn’t come back with them', async () => {
    const { world, arjun, meera, suresh, cousins } = family
    must(await setMyTag(suresh.call, cousins, members(meera.id, 'cousin')))
    must(await setMyTag(arjun.call, cousins, members(suresh.id, 'brother')))
    must(await removeMember(meera.call, cousins, suresh.id))
    for (const asks of [seeMyTag, removeMyTag, childrenIn]) expect(await asks(suresh.call, cousins)).toEqual(NOT_FOUND)
    expect(await tagSeen(meera.call, cousins, arjun.id)).toBe('brother')
    await joins(world, cousins, suresh)
    expect(await tagSeen(meera.call, cousins, suresh.id)).toBeNull()
    expect(await tagSeen(meera.call, cousins, arjun.id)).toBe('brother')
  })
})

describe('a tag', () => {
  it('names nobody from outside the circle, and not oneself', async () => {
    const { arjun, meera, suresh, circle } = family
    for (const id of [suresh.id, crypto.randomUUID()]) {
      expect(await setMyTag(arjun.call, circle, members(id, 'cousin'))).toEqual(NOT_FOUND)
    }
    const himself = await setMyTag(arjun.call, circle, members(arjun.id, 'brother'))
    expect(himself).toEqual({ ok: false, error: 'invalid_request' })
    expect(await tagSeen(meera.call, circle, arjun.id)).toBeNull()
  })

  it('that is suggested can name a child only where that child is allowed', async () => {
    const { arjun, meera, circle, child } = family
    const inviting = (call: Call, name: string) =>
      call('invite', {
        circleId: circle.id,
        email: `${name}@example.com`,
        who: { kind: 'new', name, callName: name, language: 'ta-IN', tag: childs(child.id, 'aunt') },
      } as never)
    expect(await inviting(arjun.call, 'lakshmi')).toEqual(NOT_FOUND)
    must(await allowChild(meera.call, child.id, circle))
    must(await inviting(arjun.call, 'lakshmi'))
  })

  it('sent twice is one, and other circles hear nothing', async () => {
    const { arjun, suresh, circle } = family
    const hears = await watches(suresh.call)
    const one = must(await setMyTag(arjun.call, circle, { of: null, what: 'uncle' }))
    expect(must(await setMyTag(arjun.call, circle, { of: null, what: 'uncle' }))).toEqual(one)
    expect(await hears()).toMatchObject(NOTHING)
  })

  it('shows the nickname no longer once the profile has gone', async () => {
    const { arjun, meera, cousins, child } = family
    must(await allowChild(meera.call, child.id, cousins))
    must(await setMyTag(meera.call, cousins, childs(child.id, 'mum')))
    must(await removeChild(meera.call, child.id))
    expect(await tagSeen(arjun.call, cousins, meera.id)).toBe('mum')
    expect(JSON.stringify(await membersOf(arjun.call, cousins))).not.toContain('Bujji')
  })

  it('names the child no longer in a circle that is made one without children', async () => {
    const { arjun, meera, appa, circle, child } = family
    must(await allowChild(meera.call, child.id, circle))
    must(await setMyTag(meera.call, circle, childs(child.id, 'mum')))
    must(await keepOutChildren(arjun.call, circle))
    expect(await tagSeen(arjun.call, circle, meera.id)).toBe('mum')
    // Only its own parent hears why. Anybody else hears that there is no such child.
    expect(await setMyTag(appa.call, circle, childs(child.id, 'grandfather'))).toEqual(NOT_FOUND)
    expect(await setMyTag(meera.call, circle, childs(child.id, 'mum'))).toEqual({
      ok: false,
      error: 'circle_without_children',
    })
  })

  it('of somebody who has left is theirs no more, also when they left by themselves', async () => {
    const { world, arjun, meera, circle } = family
    must(await setMyTag(arjun.call, circle, { words: 'Chotu' }))
    await world.settle()
    must(await leaveCircle(arjun.call, circle))
    await joins(world, circle, arjun)
    expect(await tagSeen(meera.call, circle, arjun.id)).toBeNull()
  })
})
