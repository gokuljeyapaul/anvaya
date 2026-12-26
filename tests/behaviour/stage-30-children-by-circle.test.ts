import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { drops, watches } from '../support/calm'
import { membersOf, send } from '../support/circles'
import { sendLetter } from '../support/letters'
import {
  allowChild,
  askParent,
  becomeParent,
  bothParents,
  childrenIn,
  circlesOf,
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
import { childs, setMyTag, tagSeen } from '../support/tags'
import { changePost, createPost, seePost, seesIn, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const refused = (error: string) => ({ ok: false, error })
let family: TwoCircles
beforeEach(async () => {
  family = await twoCircles()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('30.8 A child is in no circle at first. Where a parent allows it, everybody sees the nickname and the parents who are there, and the parent can post in the child’s name.', async () => {
  const { world, arjun, meera, circle, cousins, child } = family
  for (const home of [circle, cousins]) expect(must(await childrenIn(arjun.call, home)).items).toEqual([])
  expect(await createPost(meera.call, { text: 'Hers', circleIds: [circle.id], forChildId: child.id })).toEqual(
    refused('child_not_allowed_here'),
  )
  must(await allowChild(meera.call, child.id, circle))
  must(await allowChild(meera.call, child.id, circle))
  const shown = [{ id: child.id, name: 'Bujji', parents: [{ personId: meera.id, name: 'Meera' }] }]
  expect(must(await childrenIn(arjun.call, circle)).items).toEqual(shown)
  expect(JSON.stringify(shown)).not.toContain(child.ageBand)
  expect((await membersOf(arjun.call, circle)).map(({ name }) => name)).not.toContain('Bujji')
  const postId = await writes(meera.call, 'Hers', [circle], { forChildId: child.id })
  await world.settle()
  expect(must(await seePost(arjun.call, postId)).forChild).toEqual({ name: 'Bujji' })
  expect(must(await childrenIn(arjun.call, cousins)).items).toEqual([])
})

it('30.9 Where a child isn’t allowed, the server refuses whatever is for them, and nobody but the parents can tell that there is a child.', async () => {
  const { arjun, meera, appa, circle, cousins, child } = family
  must(await allowChild(meera.call, child.id, circle))
  const shared = await writes(meera.call, 'At the zoo', [circle, cousins])
  const letter = { to: 'everyone', text: 'From her', forChildId: child.id } as const
  const NO = refused('child_not_allowed_here')
  expect(await changePost(meera.call, shared, { forChildId: child.id })).toEqual(NO)
  expect(await sendLetter(meera.call, cousins, letter)).toEqual(NO)
  expect(must(await seePost(meera.call, shared))).not.toHaveProperty('forChild')

  // Arjun is in both circles, so he knows her from one. In the other, he hears what he would of nobody's child.
  const nobody = crypto.randomUUID()
  for (const { call } of [arjun, appa]) {
    for (const one of [
      (id: string) => setMyTag(call, cousins, childs(id)),
      (id: string) => circlesOf(call, id),
      (id: string) => seeParents(call, id),
      (id: string) => allowChild(call, id, circle),
      (id: string) => keepChildOut(call, id, circle),
      (id: string) => askParent(call, id, meera),
      (id: string) => becomeParent(call, id),
      (id: string) => stepBack(call, id),
    ]) {
      expect(await one(child.id)).toEqual(NOT_FOUND)
      expect(await one(nobody)).toEqual(NOT_FOUND)
    }
  }
})

it('30.10 A second parent joins only by their own yes. Each can step back, and neither can put the other out or take the profile away from them.', async () => {
  const { arjun, meera, appa, child, circle } = family
  must(await allowChild(meera.call, child.id, circle))
  must(await askParent(meera.call, child.id, arjun))
  expect(await seeParents(arjun.call, child.id)).toEqual(NOT_FOUND)
  expect(must(await parentRequests(arjun.call)).items).toEqual([
    {
      childId: child.id,
      name: 'Bujji',
      askedBy: { personId: meera.id, name: 'Meera' },
      circles: [{ circleId: circle.id, name: circle.name, isClosed: false }],
    },
  ])
  expect(await askParent(meera.call, child.id, appa)).toEqual(refused('parents_full'))
  must(await takeBackAsking(meera.call, child.id, arjun))
  expect(await becomeParent(arjun.call, child.id)).toEqual(NOT_FOUND)

  must(await askParent(meera.call, child.id, arjun))
  must(await becomeParent(arjun.call, child.id, [circle]))
  expect(must(await seeParents(meera.call, child.id)).items).toMatchObject([
    { personId: meera.id, hasAgreed: true },
    { personId: arjun.id, hasAgreed: true },
  ])
  for (const [one, other] of [
    [meera, arjun],
    [arjun, meera],
  ] as const) {
    expect(await takeBackAsking(one.call, child.id, other)).toEqual(NOT_FOUND)
    expect(await send(one.call, 'removeChild', { childId: child.id })).toEqual(refused('not_only_parent'))
  }
  // Whoever made the profile can go as well, and the child stays with the other.
  must(await stepBack(meera.call, child.id))
  expect(await seeParents(meera.call, child.id)).toEqual(NOT_FOUND)
  expect(must(await seeParents(arjun.call, child.id)).items).toHaveLength(1)
  expect(await stepBack(arjun.call, child.id)).toEqual(refused('last_parent'))
  must(await send(arjun.call, 'removeChild', { childId: child.id }))
})

it('30.11 A child is in a circle only while every parent says yes to it. One no is enough, and the other sees only whose yes is missing.', async () => {
  const { arjun, meera, suresh, circle, cousins, child } = family
  await bothParents(family, [circle])
  must(await allowChild(meera.call, child.id, cousins))
  expect(must(await childrenIn(suresh.call, cousins)).items).toEqual([])
  const seen = async (call: typeof arjun.call) =>
    must(await circlesOf(call, child.id)).items.find(({ circleId }) => circleId === cousins.id)
  const HERS = { name: 'Cousins', isAllowed: false, saidYes: true, waitsFor: [{ personId: arjun.id, name: 'Arjun' }] }
  expect(await seen(meera.call)).toMatchObject(HERS)
  expect(await seen(arjun.call)).toMatchObject({ isAllowed: false, saidYes: false })
  must(await allowChild(arjun.call, child.id, cousins))
  expect(must(await childrenIn(suresh.call, cousins)).items).toHaveLength(1)
  must(await keepChildOut(arjun.call, child.id, cousins))
  expect(must(await childrenIn(suresh.call, cousins)).items).toEqual([])
  // The same as when he had said nothing yet.
  expect(await seen(meera.call)).toMatchObject(HERS)
})

it('30.12 When a yes is taken back, all that was made for the child goes from that circle at once, also from open screens. It stays its author’s own, and other circles keep theirs.', async () => {
  const { world, arjun, meera, appa, circle, cousins, child } = family
  await bothParents(family, [circle, cousins])
  const forChildId = child.id
  const [here, both] = [
    await writes(meera.call, 'Here', [circle], { forChildId }),
    await writes(meera.call, 'Both', [circle, cousins], { forChildId }),
  ]
  must(await setMyTag(appa.call, circle, childs(child.id, 'grandfather')))
  await writes(meera.call, 'About the rain', [circle])
  await world.settle()
  const hears = await watches(appa.call)
  must(await keepChildOut(arjun.call, child.id, circle))
  expect(await seesIn(appa.call, circle)).toEqual(['About the rain'])
  const said = await hears()
  for (const id of [here, both]) expect(drops(said, id)).toBe(true)
  expect(await tagSeen(meera.call, circle, appa.id)).toBe('grandfather')
  expect(must(await seePost(meera.call, here))).toMatchObject({ circles: [], forChild: { name: 'Bujji' } })
  expect(await seesIn(arjun.call, cousins)).toEqual(['Both'])
  // A new yes brings none of it back.
  must(await allowChild(arjun.call, child.id, circle))
  expect(await seesIn(appa.call, circle)).toEqual(['About the rain'])
})

it('30.13 A circle can be without children, from the start or later. Then no child can be allowed or named in it, and what was there for one goes.', async () => {
  const { world, arjun, meera, circle, child } = family
  const WITHOUT = refused('circle_without_children')
  const office = must(await send<typeof circle>(meera.call, 'startCircle', { name: 'Office', withoutChildren: true }))
  expect(office).toMatchObject({ withoutChildren: true })
  expect(await allowChild(meera.call, child.id, office)).toEqual(WITHOUT)
  expect(await setMyTag(meera.call, office, childs(child.id, 'mum'))).toEqual(WITHOUT)

  must(await allowChild(meera.call, child.id, circle))
  await writes(meera.call, 'Hers', [circle], { forChildId: child.id })
  await world.settle()
  expect(await keepOutChildren(family.appa.call, circle)).toEqual(NOT_FOUND)
  expect(must(await keepOutChildren(arjun.call, circle))).toMatchObject({ withoutChildren: true, name: circle.name })
  expect(await seesIn(arjun.call, circle)).toEqual([])
  expect(must(await childrenIn(arjun.call, circle)).items).toEqual([])
  expect(must(await send(family.appa.call, 'seeCircle', { circleId: circle.id }))).toMatchObject({
    withoutChildren: true,
  })
  must(await keepOutChildren(arjun.call, circle, false))
  expect(must(await childrenIn(arjun.call, circle)).items).toEqual([])
})
