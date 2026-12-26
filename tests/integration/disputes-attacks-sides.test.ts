import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { addSide, gatheredFamily, leaveGathering, seeGathering, wordsIn } from '../support/gatherings'
import type { GatheredFamily } from '../support/gatherings'
import { must } from '../support/people'
import {
  casesOf,
  decide,
  dispute,
  found,
  NOT_FOUND,
  onlyCase,
  report,
  seeCase,
  startAdmin,
  WAR,
} from '../support/safety'

/** Attacks on a side in a gathering: reported, disputed, and decided by two admins. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: GatheredFamily
let admins: { first: Someone; second: Someone }
beforeEach(async () => {
  family = await gatheredFamily()
  // Kamala is Paati here.
  admins = { first: await newPerson(family.world, 'Lakshmi'), second: await newPerson(family.world, 'Divya') }
  family.world.change({ admins: [admins.first.id, admins.second.id] })
  for (const { call } of Object.values(admins)) must(await startAdmin(call))
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const SIDE = 'I had no umbrella.'
const turn = (id: string) => ({ kind: 'turn', id }) as const
const settles = async () => {
  await family.world.tick()
  await family.world.settle()
}
const adds = async (text = SIDE) => {
  const side = must(await addSide(family.paati.call, family.threadId, text))
  await settles()
  return side
}
const hears = async ({ call }: Someone, text = SIDE) => (await wordsIn(call, family.threadId)).includes(text)

it('a side that two reported is gone for everybody, and comes back for all but those two (held)', async () => {
  const { arjun, meera, appa, paati, circle } = family
  const side = await adds()
  for (const { call } of [meera, appa]) must(await report(call, turn(side.id), 'violence'))
  await settles()
  for (const one of [arjun, meera, appa]) expect(await hears(one)).toBe(false)
  expect(await found(arjun.call, circle)).not.toContain(side.id)
  must(await dispute(paati.call, turn(side.id)))
  await settles()
  const { id } = await onlyCase(admins.first.call)
  must(await decide(admins.first.call, id, 'open'))
  await settles()
  expect(await hears(arjun)).toBe(true)
  for (const one of [meera, appa]) expect(await hears(one)).toBe(false)
  // The other admin sees it differently.
  must(await decide(admins.second.call, id, 'closed'))
  await settles()
  expect(await hears(arjun)).toBe(false)
})

it('a side that waits for an admin takes its case along when it leaves (held)', async () => {
  const { arjun, meera, appa, paati, threadId } = family
  const side = await adds()
  for (const { call } of [meera, appa]) must(await report(call, turn(side.id), 'violence'))
  await settles()
  must(await dispute(paati.call, turn(side.id)))
  must(await leaveGathering(paati.call, side.threadId))
  await settles()
  for (const { call } of [arjun, meera]) {
    expect(await seeGathering(call, side.threadId)).toEqual(NOT_FOUND)
    expect(must(await seeGathering(call, threadId)).ledTo).toEqual([])
  }
  for (const one of await casesOf(admins.first.call)) must(await decide(admins.first.call, one.id, 'open'))
  await settles()
  expect(await seeGathering(meera.call, side.threadId)).toEqual(NOT_FOUND)
  expect(must(await seeGathering(arjun.call, threadId)).ledTo).toMatchObject([{ id: side.threadId }])
})

it('an admin never hears of a case about a side of their own, and for whoever asked it says where it is (held)', async () => {
  const { world, arjun, paati, threadId } = family
  const side = await adds(WAR)
  must(await dispute(paati.call, turn(side.id)))
  await settles()
  const { id } = await onlyCase(admins.first.call)
  world.change({ admins: [paati.id, arjun.id] })
  for (const { call } of [paati, arjun]) must(await startAdmin(call))
  expect(await casesOf(paati.call)).toEqual([])
  expect(await seeCase(paati.call, id)).toEqual(NOT_FOUND)
  expect(await onlyCase(arjun.call)).toMatchObject({ id, inYourCircle: true })
  // Being an admin shows nothing of it in the family.
  expect(await hears(arjun, WAR)).toBe(false)
  expect(JSON.stringify(must(await seeGathering(arjun.call, threadId)))).not.toContain(side.id)
})
