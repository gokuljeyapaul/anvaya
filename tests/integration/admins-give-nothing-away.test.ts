import { beforeEach, expect, it, vi } from 'vitest'
import { must } from '../support/people'
import {
  admin,
  casesOf,
  decide,
  dispute,
  heldPost,
  NOT_FOUND,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeRecords,
  startAdmin,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { seePost } from '../support/timelines'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})

it('an admin who disputes something of their own cannot tell from that whether somebody reported it', async () => {
  const { world, arjun, meera } = family
  world.change({ admins: [arjun.id] })
  must(await startAdmin(arjun.call))
  const looked = await heldPost(family)
  must(await dispute(arjun.call, postOf(looked)))
  const withoutReport = (await casesOf(arjun.call)).length

  const { postId } = await picturePost(family, 'the sea [[judge:hold]]')
  must(await report(meera.call, postOf(postId), 'intimate'))
  must(await dispute(arjun.call, postOf(postId)))
  await world.settle()
  const withReport = (await casesOf(arjun.call)).length - withoutReport
  expect(withReport).toBe(withoutReport)
})

it('nor does what they saw of their own case vanish once somebody says that it is about a child', async () => {
  const { world, arjun, meera } = family
  const { second } = await twoAdmins(world)
  world.change({ admins: [arjun.id, second.id] })
  must(await startAdmin(arjun.call))
  const id = await heldPost(family)
  must(await dispute(arjun.call, postOf(id)))
  for (const one of await casesOf(second.call)) must(await decide(second.call, one.id, 'open'))
  const lines = async () => must(await seeRecords(arjun.call)).items.length
  const before = await lines()
  must(await report(meera.call, postOf(id), 'child_sexual'))
  await world.settle()
  expect(await lines()).toBe(before)
})

it('letting one copy of a picture through opens nothing that an admin closed elsewhere as being about a child', async () => {
  const { world, arjun, meera } = family
  const { first, second } = await twoAdmins(world)
  const { postId } = await picturePost(family, 'Mangoes')
  must(await report(meera.call, postOf(postId), 'child_sexual'))
  await world.settle()
  for (const { id } of await casesOf(first.call)) must(await decide(first.call, id, 'closed'))

  const { postId: copy } = await picturePost(family, 'Mangoes')
  await world.settle()
  must(await dispute(arjun.call, postOf(copy)))
  const copies = await casesOf(second.call)
  expect(copies).toHaveLength(1)
  for (const { id } of copies) must(await decide(second.call, id, 'open'))
  await world.settle()

  const { postId: later } = await picturePost(family, 'Mangoes')
  await world.settle()
  expect(must(await seePost(arjun.call, later))).toMatchObject({ check: { status: 'held' } })
  expect(await seePost(meera.call, later)).toEqual(NOT_FOUND)
})

it('signing out ends being an admin also while the sign-in service is down', async () => {
  const { world } = family
  const { call } = await admin(world)
  const cookie = world.cookiesOf(call)
  world.signIn.endSession = () => Promise.reject(new Error('down'))
  world.restart()
  await call('signOut', {})
  expect((await world.send('GET', '/admin/cases', { cookie })).status).toBe(404)
})
