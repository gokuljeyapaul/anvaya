import { beforeEach, describe, expect, it, vi } from 'vitest'
import { leaveCircle, newPerson, startAlone } from '../support/circles'
import { seeLetter, seeLetters, sendLetter } from '../support/letters'
import {
  allowChild,
  askParent,
  becomeParent,
  bothParents,
  childrenIn,
  circlesOf,
  keepChildOut,
  parentRequests,
  seeParents,
  stepBack,
  twoCircles,
} from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { block, NOT_FOUND } from '../support/safety'
import { createPost, seeChildPosts, seePost, seesIn, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: TwoCircles
beforeEach(async () => {
  family = await twoCircles()
})

describe('a second parent', () => {
  it('can only be somebody else, from a circle that both are in', async () => {
    const { world, meera, child } = family
    const stranger = await newPerson(world, 'Stranger')
    must(await startAlone(stranger.call, 'Others'))
    expect(await askParent(meera.call, child.id, stranger)).toEqual(NOT_FOUND)
    expect(await askParent(meera.call, crypto.randomUUID(), stranger)).toEqual(NOT_FOUND)
    expect(must(await parentRequests(stranger.call)).items).toEqual([])
    expect(must(await seeParents(meera.call, child.id)).items).toHaveLength(1)
  })

  it('isn’t asked by somebody they have blocked, who can’t tell', async () => {
    const { arjun, meera, appa, child } = family
    must(await block(arjun.call, meera))
    must(await askParent(meera.call, child.id, arjun))
    expect(must(await parentRequests(arjun.call)).items).toEqual([])
    expect(await becomeParent(arjun.call, child.id)).toEqual(NOT_FOUND)
    // As if he simply hadn't answered.
    const [, asked] = must(await seeParents(meera.call, child.id)).items
    expect(asked).toMatchObject({ personId: arjun.id, hasAgreed: false })
    expect(await askParent(meera.call, child.id, appa)).toEqual({ ok: false, error: 'parents_full' })
  })

  it('says yes only to circles they were asked about, and the child goes from the others', async () => {
    const { world, arjun, meera, suresh, circle, cousins, child } = family
    for (const home of [circle, cousins]) must(await allowChild(meera.call, child.id, home))
    await writes(meera.call, 'Hers', [cousins], { forChildId: child.id })
    await world.settle()
    must(await askParent(meera.call, child.id, arjun))
    // Being asked changes nothing yet.
    expect(must(await childrenIn(suresh.call, cousins)).items).toHaveLength(1)
    const other = must(await startAlone(arjun.call, 'Other'))
    expect(await becomeParent(arjun.call, child.id, [circle, other])).toEqual(NOT_FOUND)
    must(await becomeParent(arjun.call, child.id, [circle]))
    expect(must(await childrenIn(suresh.call, cousins)).items).toEqual([])
    expect(await seesIn(suresh.call, cousins)).toEqual([])
    expect(must(await childrenIn(arjun.call, circle)).items).toHaveLength(1)
  })

  it('gets nothing that the first one keeps for themselves', async () => {
    const { arjun, meera, child } = family
    const postId = await writes(meera.call, 'Only mine', [], { forChildId: child.id })
    await bothParents(family)
    expect(await seePost(arjun.call, postId)).toEqual(NOT_FOUND)
    expect(must(await seeChildPosts(arjun.call, child.id)).items).toEqual([])
    must(await stepBack(arjun.call, child.id))
    expect(must(await seePost(meera.call, postId))).toMatchObject({ forChild: { name: 'Bujji' } })
  })

  it('who said no can’t send an old yes again', async () => {
    const { arjun, meera, child } = family
    must(await askParent(meera.call, child.id, arjun))
    must(await stepBack(arjun.call, child.id))
    expect(await becomeParent(arjun.call, child.id)).toEqual(NOT_FOUND)
    expect(must(await parentRequests(arjun.call)).items).toEqual([])
  })

  it('who leaves the circle takes their yes to it along, and the child goes from there', async () => {
    const { arjun, meera, appa, circle, child } = family
    await bothParents(family, [circle])
    must(await leaveCircle(arjun.call, circle))
    const [here] = must(await circlesOf(meera.call, child.id)).items
    expect(here).toMatchObject({ isAllowed: false, waitsFor: [{ personId: arjun.id }] })
    expect(must(await childrenIn(appa.call, circle)).items).toEqual([])
  })
})

describe('a yes to a circle', () => {
  it('can’t be given for one that no parent is in', async () => {
    const { meera, suresh, child } = family
    const theirs = must(await startAlone(suresh.call, 'Theirs'))
    expect(await allowChild(meera.call, child.id, theirs)).toEqual(NOT_FOUND)
    expect(must(await circlesOf(meera.call, child.id)).items.map(({ circleId }) => circleId)).not.toContain(theirs.id)
  })

  it('taken back takes back letters that wait, and leaves those that landed without the nickname', async () => {
    const { world, arjun, meera, circle, child } = family
    must(await allowChild(meera.call, child.id, circle))
    const from = (text: string) => sendLetter(meera.call, circle, { to: 'everyone', text, forChildId: child.id })
    const landed = must(await from('Landed')).id
    await world.settle()
    expect(must(await seeLetter(arjun.call, landed))).toMatchObject({ forChild: { name: 'Bujji' } })
    world.change({ shareWaitMinutes: 10 })
    must(await from('Waits'))
    must(await keepChildOut(meera.call, child.id, circle))
    expect(must(await seeLetter(arjun.call, landed))).not.toHaveProperty('forChild')
    expect(must(await seeLetters(arjun.call)).items).toHaveLength(1)
  })

  it('counts for one circle: a post for two is refused whole when one of them isn’t allowed', async () => {
    const { arjun, meera, circle, cousins, child } = family
    must(await allowChild(meera.call, child.id, circle))
    const both = { text: 'Both', circleIds: [circle.id, cousins.id], forChildId: child.id }
    expect(await createPost(meera.call, both)).toEqual({ ok: false, error: 'child_not_allowed_here' })
    expect(await seesIn(arjun.call, circle)).toEqual([])
  })
})
