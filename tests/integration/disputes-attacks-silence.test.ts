import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { must } from '../support/people'
import {
  casesOf,
  decide,
  NOT_FOUND,
  postOf,
  report,
  safeFamily,
  seeCase,
  seeReports,
  takeBackReport,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { seePost, writes } from '../support/timelines'
import type { Someone } from '../support/circles'

/** Attacks on "both admins hear of it", and on what one person can do to the time of two. */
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

const shares = async (text: string) => {
  const id = await writes(family.arjun.call, text, [family.circle])
  await family.world.settle()
  return id
}
async function says(who: Someone, id: string) {
  must(await report(who.call, postOf(id), 'child_sexual'))
  await family.world.settle()
}
async function saysAgain(who: Someone, id: string) {
  const [last] = must(await seeReports(who.call)).items
  must(await takeBackReport(who.call, last?.id ?? ''))
  await says(who, id)
}
const caseIds = async () => (await casesOf(admins.first.call)).map(({ id }) => id)

it('one person repeating what an admin has answered uses up nobody’s messages about another child (held)', async () => {
  const { world, meera, appa } = family
  const [answered, other] = [await shares('Bath day'), await shares('At the river')]
  await says(meera, answered)
  const [caseId = ''] = await caseIds()
  must(await decide(admins.first.call, caseId, 'open'))
  await world.settle()
  for (let time = 0; time < 5; time++) await saysAgain(meera, answered)

  const sent = world.email.sent.length
  await says(appa, other)
  expect(await seePost(meera.call, other)).toEqual(NOT_FOUND)
  expect(world.email.sent).toHaveLength(sent + 2)
})

it('both admins hear of a child, however many other things one person has said that of on that day', async () => {
  const { world, meera, appa } = family
  for (const text of ['One', 'Two', 'Three', 'Four', 'Five']) await says(meera, await shares(text))
  const other = await shares('At the river')
  const sent = world.email.sent.length
  await says(appa, other)
  expect(world.email.sent).toHaveLength(sent + 2)
})

it('somebody whom an admin has just answered cannot keep the other admin from deciding (held)', async () => {
  const { world, meera, arjun } = family
  const id = await shares('Bath day')
  await says(meera, id)
  const [caseId = ''] = await caseIds()
  must(await decide(admins.first.call, caseId, 'open'))
  await world.settle()
  must(await seeCase(admins.second.call, caseId))
  await saysAgain(meera, id)
  // They saw it as open. Now it waits, and they have to look once more: nothing is lost by that.
  expect(await decide(admins.second.call, caseId, 'closed')).toEqual({ ok: false, error: 'look_again' })
  must(await seeCase(admins.second.call, caseId))
  must(await decide(admins.second.call, caseId, 'closed'))
  await world.settle()
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held' } })
})
