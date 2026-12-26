import type { Check } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { must } from '../support/people'
import { decide, dispute, heldPost, onlyCase, postOf, report, safeFamily, twoAdmins } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, seePost } from '../support/timelines'

/** Whoever asked for a person to look hears that one did, and nobody else hears that somebody asked. */
let family: SafeFamily
let admins: Awaited<ReturnType<typeof twoAdmins>>
let id: string
beforeEach(async () => {
  family = await safeFamily()
  admins = await twoAdmins(family.world)
  id = await heldPost(family)
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const check = async () => (must(await seePost(family.arjun.call, id)) as { check?: Check }).check
const decides = async (decision: 'open' | 'closed') => {
  must(await decide(admins.first.call, (await onlyCase(admins.first.call)).id, decision))
  await family.world.settle()
}

it('says so each time that it stays closed, and nothing while they wait', async () => {
  expect(await check()).not.toHaveProperty('answered')
  must(await dispute(family.arjun.call, postOf(id)))
  expect(await check()).toMatchObject({ status: 'disputed' })
  expect(await check()).not.toHaveProperty('answered')
  await decides('closed')
  expect(await check()).toMatchObject({ status: 'held', answered: 'once' })
  must(await dispute(family.arjun.call, postOf(id)))
  expect(await check()).not.toHaveProperty('answered')
  await decides('closed')
  expect(await check()).toMatchObject({ status: 'held', answered: 'twice' })
  must(await changePost(family.arjun.call, id, { text: 'The jackfruit peace [[threats:0.5]]' }))
  await family.world.settle()
  expect(await check()).toMatchObject({ status: 'held' })
  expect(await check()).not.toHaveProperty('answered')
})

it('says nothing of an admin who looked without being asked', async () => {
  must(await dispute(family.arjun.call, postOf(id)))
  await decides('open')
  expect(await check()).toBeUndefined()
  must(await report(family.appa.call, postOf(id), 'child_sexual'))
  await family.world.settle()
  expect(await check()).toMatchObject({ status: 'held' })
  expect(await check()).not.toHaveProperty('answered')
})
