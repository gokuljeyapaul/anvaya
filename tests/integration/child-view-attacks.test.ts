import { beforeEach, expect, it, vi } from 'vitest'
import { handedOver, leaveView, openView, seePhones, seeStories, seeStory, seeView } from '../support/children'
import { PASSWORD } from '../support/circles'
import { seeCircles } from '../support/home'
import { minutesPass } from '../support/letter-drafts'
import { askParent, becomeParent, stepBack } from '../support/parents'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** SPEC 17.12 and 17.13: what happens elsewhere never gives the phone in a child's hand more. */
vi.setConfig({ testTimeout: 60_000 })
let world: World
beforeEach(async () => {
  world = await createWorld()
})
const another = async () => {
  const call = world.browser()
  must(await call('signIn', { email: 'meera@example.com', password: PASSWORD }))
  return call
}

it('a parent who steps back elsewhere leaves a phone that opens nothing, neither for the child nor as theirs', async () => {
  const { arjun, meera, circle, child, storyId, phone } = await handedOver(world, 'no_limit')
  must(await askParent(await another(), child.id, arjun))
  must(await becomeParent(arjun.call, child.id, [circle]))
  must(await stepBack(await another(), child.id))
  expect(meera.id).not.toBe(arjun.id)
  expect((await seeStory(phone, storyId)).ok).toBe(false)
  expect((await seeCircles(phone)).ok).toBe(false)
})

it('a new hand-over of another phone gives the first one nothing', async () => {
  const { child, storyId, phone } = await handedOver(world, '10_minutes')
  await minutesPass(world, 10)
  const tablet = await another()
  must(await openView(tablet, child.id, 'no_limit'))
  must(await seeStory(tablet, storyId))
  expect((await seeStory(phone, storyId)).ok).toBe(false)
  must(await leaveView(tablet, { password: PASSWORD }))
  expect((await seeStory(phone, storyId)).ok).toBe(false)
  expect(must(await seeView(phone)).secondsLeft).toBe(0)
})

it('signing in on the phone, or a new password, gives the child nothing', async () => {
  const { child, storyId, phone } = await handedOver(world, '10_minutes')
  await minutesPass(world, 10)
  expect((await phone('signIn', { email: 'meera@example.com', password: PASSWORD })).ok).toBe(false)
  expect((await seeStory(phone, storyId)).ok).toBe(false)
  must(await (await another())('signOutOthers', {}))
  expect((await seeStories(phone)).ok).toBe(false)
  expect((await seeCircles(phone)).ok).toBe(false)
  expect(must(await seePhones(await another(), child.id)).openOn).toEqual([])
})
