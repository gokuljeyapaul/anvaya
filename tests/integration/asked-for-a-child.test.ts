import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createChild, previewFor, removeChild, seeShelf, updateChild, withAChild } from '../support/children'
import type { Household } from '../support/children'
import { relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks, seeThread, tells } from '../support/conversations'
import { everything } from '../support/housekeeping'
import { appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { BAD, found, report } from '../support/safety'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** SPEC 17.11. Meera asks Arjun something for her child. */
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

let world: World
let family: Household
let kavya: Someone
beforeEach(async () => {
  world = await createWorld()
  family = await withAChild(world)
  kavya = await relativeIn(world, family.circle, 'Kavya')
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const asksForHer = () => asks(family.meera, family.circle, family.arjun, 'Why is the sea salty?', family.child.id)

it('whoever holds the private link reads for whom it is, and gets no id', async () => {
  const other = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(other)
  const child = must(await createChild(arjun, circle))
  const input = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
  const { linkUrl } = must(await ask(arjun, { ...input, forChildId: child.id }))
  const seen = must(await other.browser(linkUrl)('seeQuestion', {}))
  expect(seen).toMatchObject({ askedBy: 'Arjun', forChild: { name: 'Kuttima' } })
  expect(JSON.stringify(seen)).not.toContain(child.id)
})

it('when the child’s profile goes, the question stays, without the nickname', async () => {
  const thread = await asksForHer()
  await world.settle()
  must(await removeChild(family.meera.call, family.child.id))
  const { turns } = must(await seeThread(family.arjun.call, thread))
  expect(turns).toMatchObject([{ text: 'Why is the sea salty?', author: { name: 'Meera' } }])
  expect(JSON.stringify(await everything(world))).not.toContain('Kuttima')
})

it('the nickname is checked with the question, when it is asked and when it changes', async () => {
  const { meera, arjun, circle, child } = family
  const before = await found(arjun.call, circle)
  must(await updateChild(meera.call, child.id, { name: BAD, ageBand: '4-6' }))
  const held = await asksForHer()
  await world.settle()
  expect(must(await seeThread(meera.call, held)).turns[0]?.check).toMatchObject({ status: 'held' })
  expect(await found(arjun.call, circle)).toBe(before)

  must(await updateChild(meera.call, child.id, { name: 'Kuttima', ageBand: '4-6' }))
  await world.settle()
  expect(must(await seeThread(arjun.call, held)).turns[0]?.forChild).toEqual({ name: 'Kuttima' })
  must(await updateChild(meera.call, child.id, { name: BAD, ageBand: '4-6' }))
  await world.settle()
  expect(await seeThread(arjun.call, held)).toEqual({ ok: false, error: 'not_found' })
})

it('whoever can’t read the question isn’t told for whom it was', async () => {
  const { meera, arjun, circle } = family
  const thread = await asksForHer()
  await tells(arjun, meera, thread)
  await world.settle()
  const ravi = await relativeIn(world, circle, 'Ravi')
  const suresh = await relativeIn(world, circle, 'Suresh')
  expect(await found(suresh.call, circle)).toContain('Kuttima')
  for (const { call } of [kavya, ravi]) must(await report(call, { kind: 'turn', id: thread.turns[0]?.id ?? '' }))
  await world.settle()
  expect(await found(suresh.call, circle)).not.toContain('Kuttima')
  expect(JSON.stringify(must(await seeThread(suresh.call, thread)))).not.toContain('Kuttima')
})

it('the answer is on no shelf by itself, and gets there only by the rules for any story', async () => {
  const { meera, arjun, child } = family
  const storyId = await tells(arjun, meera, await asksForHer())
  await world.settle()
  expect(must(await seeShelf(meera.call, child.id)).items).toEqual([])
  // It was typed, so there is nothing for a child to hear.
  expect(await previewFor(meera.call, child.id, storyId)).toEqual({ ok: false, error: 'not_for_children' })
})
