import { afterEach, beforeEach, expect, it } from 'vitest'
import { must } from '../support/people'
import {
  askWho,
  dispute,
  heldPost,
  lookAt,
  mark,
  NOT_FOUND,
  onlyCase,
  postOf,
  report,
  safeFamily,
  takeOrder,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { writes } from '../support/timelines'

/**
 * What the page promises before somebody asks for a look: whose it is, an admin is told only when a child may be in it,
 * or for an order. It is the same sentence for everybody, so that nobody reads from it what was reported.
 */
let family: SafeFamily
let admins: Awaited<ReturnType<typeof twoAdmins>>
beforeEach(async () => {
  family = await safeFamily()
  admins = await twoAdmins(family.world)
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const REASONS = ['police_report', 'court_order', 'child_in_danger']
const asks = async (id: string) => {
  must(await dispute(family.arjun.call, postOf(id)))
  return onlyCase(admins.first.call)
}
async function givesNoName(caseId: string) {
  for (const { call } of [admins.first, admins.second])
    for (const because of REASONS) expect(await askWho(call, caseId, because)).toEqual(NOT_FOUND)
}
async function givesTheName(caseId: string) {
  expect(must(await askWho(admins.first.call, caseId)).people).toMatchObject([{ name: 'Arjun' }])
}

it('gives no name for a reason but a child or an order, and shows nothing else of theirs', async () => {
  const id = await heldPost(family)
  await heldPost(family, `Somewhere else entirely ${mark('threats', 0.5)}`)
  const found = await asks(id)
  await givesNoName(found.id)
  const said = JSON.stringify([found, must(await lookAt(admins.first.call, found.id))])
  expect(said).toContain('jackfruit')
  expect(said).not.toMatch(/Arjun|Somewhere else/)
  expect(said).not.toContain(family.arjun.id)
  // They do read this, so the page says so.
  expect(found.heldBefore).toBe(1)
})

it.each(['before', 'after'])('gives none when others reported it, the last time %s they asked', async (when) => {
  const id = await writes(family.arjun.call, 'The jackfruit war', [family.circle])
  const reported = async () => {
    for (const { call } of [family.appa, family.meera]) must(await report(call, postOf(id), 'threats'))
    await family.world.settle()
  }
  await reported()
  const { id: caseId } = await asks(id)
  if (when === 'after') must(await report(family.appa.call, postOf(id), 'intimate'))
  await givesNoName(caseId)
})

it('gives it when somebody said that a child is in it', async () => {
  const id = await writes(family.arjun.call, 'The jackfruit war', [family.circle])
  must(await report(family.appa.call, postOf(id), 'child_sexual'))
  await family.world.settle()
  await givesTheName((await asks(id)).id)
})

it('gives it for an order', async () => {
  const id = await heldPost(family)
  const { id: caseId } = await asks(id)
  await givesNoName(caseId)
  must(await takeOrder(admins.first.call, postOf(id)))
  await givesTheName(caseId)
})
