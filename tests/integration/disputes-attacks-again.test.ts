import type { SafetyCategory } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newPerson, relativeIn, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks, renames, titleFor } from '../support/conversations'
import { must } from '../support/people'
import {
  casesOf,
  decide,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeReports,
  takeBackReport,
  takeOrder,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, seePost, writes } from '../support/timelines'

/** Attacks on SPEC 22.8, "Each person can close exactly that so only once", and on what stays let through. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })
let family: SafeFamily
let admins: Awaited<ReturnType<typeof twoAdmins>>
beforeEach(async () => {
  family = await safeFamily()
  admins = await twoAdmins(family.world)
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

const share = async (by?: Someone) => {
  const { postId } = await picturePost(family, 'Mangoes', by)
  await family.world.settle()
  return postId
}
async function says(who: Someone, id: string, category: SafetyCategory = 'child_sexual') {
  must(await report(who.call, postOf(id), category))
  await family.world.settle()
}
async function takesBack(who: Someone) {
  const [last] = must(await seeReports(who.call)).items
  must(await takeBackReport(who.call, last?.id ?? ''))
  await family.world.settle()
}
async function letAllThrough() {
  for (const { id, decision } of await casesOf(admins.first.call))
    if (decision === 'waiting') must(await decide(admins.first.call, id, 'open'))
  await family.world.settle()
}
const isOpen = async (id: string, by = family.arjun) => {
  await family.world.settle()
  return !('check' in must(await seePost(by.call, id)))
}

it('one person closes the same picture once, and not once more for each post that it is in', async () => {
  const { meera } = family
  const [one, two, three] = [await share(), await share(), await share()]
  await says(meera, one)
  await letAllThrough()
  expect(await isOpen(one)).toBe(true)
  await says(meera, two)
  // An admin has answered them about this very picture. The other two needn't go with it once more.
  expect({ one: await isOpen(one), three: await isOpen(three) }).toEqual({ one: true, three: true })
})

it('a word that its author mends doesn’t bring back a report that an admin has answered', async () => {
  const { world, arjun, meera } = family
  const id = await share()
  await says(meera, id, 'intimate')
  expect(await isOpen(id)).toBe(false)
  await letAllThrough()
  expect(await isOpen(id)).toBe(true)
  const sent = world.email.sent.length
  must(await changePost(arjun.call, id, { text: 'Look at these' }))
  // Nobody has said anything since.
  expect(await isOpen(id)).toBe(true)
  expect(world.email.sent).toHaveLength(sent)
})

it('nor does an ordinary report after that turn it into a child case again', async () => {
  const { arjun, meera, appa } = family
  const id = await share()
  await says(meera, id)
  await letAllThrough()
  must(await changePost(arjun.call, id, { text: 'Look at these' }))
  expect(await isOpen(id)).toBe(true)
  await says(appa, id, 'violence')
  const waiting = (await casesOf(admins.first.call)).filter(({ decision }) => decision === 'waiting')
  expect(waiting).toEqual([])
})

it('a second person who says something else doesn’t close the picture for strangers for good', async () => {
  const { world, meera, appa, arjun } = family
  const id = await share()
  const stranger = await newPerson(world, 'Joseph')
  const home = must(await startAlone(stranger.call, 'Another family'))
  const { postId: elsewhere } = await picturePost({ ...family, circle: home }, 'Mangoes', stranger)
  await world.settle()
  must(await report(appa.call, postOf(id), 'violence'))
  await says(meera, id)
  // By the strictest mark it is fine, so for them it is open.
  expect(await isOpen(elsewhere, stranger)).toBe(true)
  // More serious than before, but nothing about a child.
  must(await report(appa.call, postOf(id), 'intimate'))
  await world.settle()
  expect(await isOpen(id, arjun)).toBe(false)
  expect(await isOpen(elsewhere, stranger)).toBe(true)
})

it('after its author changed a word, somebody new still closes the same file elsewhere with it', async () => {
  const { arjun, meera, appa } = family
  const [one, two] = [await share(), await share()]
  await says(meera, one)
  await letAllThrough()
  must(await changePost(arjun.call, one, { text: 'Look at these' }))
  expect(await isOpen(one)).toBe(true)
  await says(appa, one)
  expect({ one: await isOpen(one), two: await isOpen(two) }).toEqual({ one: false, two: false })
})

it('what its author changed while it was closed can still be let through, and then opens (held)', async () => {
  const { arjun, meera, appa } = family
  const id = await share()
  await says(meera, id)
  must(await changePost(arjun.call, id, { text: 'Look at these' }))
  expect(await isOpen(id)).toBe(false)
  await letAllThrough()
  expect(await isOpen(id)).toBe(true)
  must(await seePost(appa.call, id))
})

it('both parents and an aunt close it once each, and none of them a second time (held)', async () => {
  const { world, circle, meera, appa } = family
  const kavya = await relativeIn(world, circle, 'Kavya')
  const id = await writes(family.arjun.call, 'Bath day', [circle])
  await world.settle()
  for (const who of [meera, appa, kavya]) {
    await says(who, id)
    expect(await isOpen(id)).toBe(false)
    await letAllThrough()
    expect(await isOpen(id)).toBe(true)
  }
  for (const who of [kavya, appa, meera, kavya]) {
    await takesBack(who)
    await says(who, id)
    expect(await isOpen(id)).toBe(true)
  }
})

it('an order about a title of a conversation takes it away, and undoing it brings it back', async () => {
  const { world, meera, appa, circle } = family
  const thread = await asks(meera, circle, appa)
  must(await renames(meera.call, thread, 'By the sea'))
  await world.settle()
  expect(await titleFor(appa.call, thread)).toBe('By the sea')
  const { id } = must(await takeOrder(admins.first.call, { kind: 'thread', id: thread.id }))
  await world.settle()
  expect(await titleFor(appa.call, thread)).not.toBe('By the sea')
  must(await decide(admins.first.call, id, 'open'))
  await world.settle()
  expect(await titleFor(appa.call, thread)).toBe('By the sea')
})
