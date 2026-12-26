import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { invitationFor, membersOf, newPerson, relativeIn, removeMember, send, setRole } from '../support/circles'
import { accepts, seesInvitation } from '../support/invitations'
import { allowChild, askParent, becomeParent, keepChildOut, twoCircles } from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { BAD, NOT_FOUND, report } from '../support/safety'
import {
  childs,
  inviteAs,
  inWords,
  members,
  removeMyTag,
  seeMyTag,
  setMyTag,
  tagSeen,
  takeOutTag,
} from '../support/tags'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: TwoCircles
beforeEach(async () => {
  family = await twoCircles()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('30.1 In each circle somebody can say who they are there, in their own words or as “whose” and “what”. Everybody in that circle sees it, and nobody in another one.', async () => {
  const { world, arjun, meera, appa, suresh, circle, cousins } = family
  must(await setMyTag(arjun.call, circle, { words: 'Chotu' }))
  must(await setMyTag(arjun.call, cousins, members(meera.id, 'husband')))
  must(await setMyTag(appa.call, circle, { of: null, what: 'grandfather' }))
  await world.settle()
  for (const { call } of [arjun, meera, appa]) {
    expect(await tagSeen(call, circle, arjun.id)).toBe('Chotu')
    expect(await tagSeen(call, circle, appa.id)).toBe('grandfather')
  }
  for (const { call } of [meera, suresh]) expect(await tagSeen(call, cousins, arjun.id)).toBe('Meera’s husband')
  // Nothing is worked out: Meera has said nothing of herself.
  expect(await tagSeen(arjun.call, cousins, meera.id)).toBeNull()
  expect(await tagSeen(arjun.call, circle, meera.id)).toBeNull()
})

it('30.2 Whoever invites somebody can suggest it. Until they have said yes themselves, only they see it, once they are in.', async () => {
  const { world, arjun, meera, circle } = family
  must(await inviteAs(arjun.call, circle, 'Lakshmi', { of: null, what: 'grandmother' }))
  await world.settle()
  const lakshmi = await newPerson(world, 'Lakshmi')
  const token = await invitationFor(world, 'Lakshmi')
  expect(JSON.stringify(await seesInvitation(lakshmi.call, token))).not.toContain('grandmother')
  must(await accepts(lakshmi.call, token))
  const mine = must(await seeMyTag(lakshmi.call, circle))
  expect([mine.tag, inWords(mine.suggested)]).toEqual([null, 'grandmother'])
  for (const { call } of [arjun, meera]) {
    expect(JSON.stringify(await membersOf(call, circle))).not.toContain('grandmother')
  }
  must(await setMyTag(lakshmi.call, circle, { of: null, what: 'grandmother' }))
  expect(await tagSeen(meera.call, circle, lakshmi.id)).toBe('grandmother')
  expect(must(await seeMyTag(lakshmi.call, circle)).suggested).toBeNull()
})

it('30.3 Only they themselves can change it, or take it away. A core member can take a bad one away, and never put another in its place.', async () => {
  const { world, arjun, meera, appa, circle } = family
  must(await setMyTag(appa.call, circle, { words: 'The boss' }))
  await world.settle()
  expect(await takeOutTag(appa.call, circle, arjun.id)).toEqual(NOT_FOUND)
  must(await takeOutTag(meera.call, circle, appa.id))
  expect(await tagSeen(arjun.call, circle, appa.id)).toBeNull()
  must(await setMyTag(appa.call, circle, { of: null, what: 'uncle' }))
  expect(await tagSeen(arjun.call, circle, appa.id)).toBe('uncle')
  must(await removeMyTag(appa.call, circle))
  expect(await tagSeen(arjun.call, circle, appa.id)).toBeNull()
})

it('30.4 What somebody calls another stays private, beside what that one says of themselves.', async () => {
  const { arjun, meera, appa, circle } = family
  const calls = { circleId: circle.id, personId: appa.id, callName: 'Appa' }
  must(await send(arjun.call, 'changeRelationship', calls))
  must(await setMyTag(appa.call, circle, { of: null, what: 'grandfather' }))
  const about = async (call: typeof arjun.call) => (await membersOf(call, circle)).find(({ id }) => id === appa.id)
  expect(await about(arjun.call)).toMatchObject({ callName: 'Appa', tag: { what: 'grandfather' } })
  expect(await about(meera.call)).toMatchObject({ callName: null, tag: { what: 'grandfather' } })
  expect(await about(appa.call)).toMatchObject({ callName: null })
})

it('30.5 A tag can name a child only where the child is allowed, also for their own parents. A no of either parent takes the name out of every tag there at once.', async () => {
  const { world, arjun, meera, appa, circle, cousins, child } = family
  const saysMum = () => setMyTag(meera.call, cousins, childs(child.id, 'mum'))
  // Only their parents hear why.
  expect(await saysMum()).toEqual({ ok: false, error: 'child_not_allowed_here' })
  expect(await tagSeen(arjun.call, cousins, meera.id)).toBeNull()
  must(await allowChild(meera.call, child.id, cousins))
  must(await saysMum())
  expect(await tagSeen(arjun.call, cousins, meera.id)).toBe('Bujji’s mum')
  const says = () => setMyTag(appa.call, circle, childs(child.id, 'grandfather'))
  expect(await says()).toEqual(NOT_FOUND)
  must(await allowChild(meera.call, child.id, circle))
  must(await says())
  expect(await tagSeen(arjun.call, circle, appa.id)).toBe('Bujji’s grandfather')

  must(await askParent(meera.call, child.id, arjun))
  must(await becomeParent(arjun.call, child.id, [circle, cousins]))
  must(await keepChildOut(arjun.call, child.id, cousins))
  expect(await tagSeen(arjun.call, cousins, meera.id)).toBe('mum')
  expect(await saysMum()).toEqual({ ok: false, error: 'child_not_allowed_here' })
  // Her own words are hers.
  must(await setMyTag(meera.call, cousins, { words: 'Bujji’s mum' }))
  await world.settle()
  expect(await tagSeen(arjun.call, cousins, meera.id)).toBe('Bujji’s mum')
})

it('30.6 Words are checked before others see them, and two people can close them, like a name.', async () => {
  const { world, arjun, meera, appa, circle } = family
  must(await setMyTag(arjun.call, circle, { words: 'Chotu' }))
  await world.settle()
  must(await setMyTag(arjun.call, circle, { words: `This ${BAD}` }))
  await world.settle()
  expect(await tagSeen(meera.call, circle, arjun.id)).toBe('Chotu')
  expect(must(await seeMyTag(arjun.call, circle)).tag).toMatchObject({ check: { status: 'held' } })

  must(await setMyTag(arjun.call, circle, { words: 'Better than all of you' }))
  await world.settle()
  const seen = (await membersOf(meera.call, circle)).find(({ id }) => id === arjun.id) as { tag?: { id: string } }
  const what = { kind: 'tag', id: seen.tag?.id ?? '' } as const
  must(await report(meera.call, what))
  expect(await tagSeen(meera.call, circle, arjun.id)).toBeNull()
  expect(await tagSeen(appa.call, circle, arjun.id)).toBe('Better than all of you')
  must(await report(appa.call, what))
  const kavya = await relativeIn(world, circle, 'Kavya')
  expect(await tagSeen(kavya.call, circle, arjun.id)).toBeNull()
})

it('30.7 When the one somebody named has gone from the circle, their name goes from it too.', async () => {
  const { arjun, meera, appa, circle, cousins, child } = family
  must(await allowChild(meera.call, child.id, circle))
  must(await setMyTag(appa.call, circle, childs(child.id, 'grandfather')))
  must(await setMyTag(arjun.call, cousins, members(meera.id, 'husband')))
  must(await keepChildOut(meera.call, child.id, circle))
  expect(await tagSeen(arjun.call, circle, appa.id)).toBe('grandfather')
  must(await setRole(meera.call, cousins, arjun.id, 'core'))
  must(await removeMember(arjun.call, cousins, meera.id))
  expect(await tagSeen(arjun.call, cousins, arjun.id)).toBe('husband')
})
