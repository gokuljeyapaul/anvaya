import { afterEach, beforeEach, expect, it } from 'vitest'
import { updateProfile } from '../support/circles'
import { createChild } from '../support/children'
import { asks, tells } from '../support/conversations'
import { must } from '../support/people'
import {
  decide,
  disputedPost,
  dispute,
  heldPost,
  NOT_FOUND,
  onlyCase,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeCase,
  seeCases,
  seeRecords,
  seeReports,
  startAdmin,
  shutDown,
  takeBackReport,
  twoAdmins,
} from '../support/safety'
import type { Someone } from '../support/circles'
import type { SafeFamily } from '../support/safety'
import { changePost, seePost } from '../support/timelines'

/** SPEC 22.8: what an admin let through, and somebody then says is about a child. */
let family: SafeFamily
let admins: Awaited<ReturnType<typeof twoAdmins>>
beforeEach(async () => {
  family = await safeFamily()
  admins = await twoAdmins(family.world)
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

const isOpen = async (id: string) => {
  await family.world.settle()
  const seen = await seePost(family.appa.call, id)
  if (!seen.ok) expect(seen).toEqual(NOT_FOUND)
  return seen.ok
}
async function takesBack(reporter: Someone) {
  const [last] = must(await seeReports(reporter.call)).items
  must(await takeBackReport(reporter.call, last?.id ?? ''))
}
async function letThrough(caseId: string) {
  must(await seeCase(admins.second.call, caseId))
  must(await decide(admins.second.call, caseId, 'open'))
}
/** Something that an admin has just let through. */
async function justLetThrough(): Promise<{ id: string; caseId: string }> {
  const id = await disputedPost(family)
  const { id: caseId } = await onlyCase(admins.first.call)
  await letThrough(caseId)
  expect(await isOpen(id)).toBe(true)
  return { id, caseId }
}

it('it closes at once, both admins hear of it, and only an admin opens it again', async () => {
  const { world, arjun, meera } = family
  const { id, caseId } = await justLetThrough()
  const sent = world.email.sent.length
  must(await report(meera.call, postOf(id), 'child_sexual'))
  expect(await isOpen(id)).toBe(false)
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held', about: null } })
  expect(world.email.sent).toHaveLength(sent + 2)
  expect(await onlyCase(admins.first.call)).toMatchObject({ id: caseId, why: 'child', decision: 'waiting' })
  expect((await world.db.query('select 1 from child_case where thing_id = $1', [id])).rows).toHaveLength(1)

  await takesBack(meera)
  expect(await isOpen(id)).toBe(false)
  must(await changePost(arjun.call, id, { text: 'Only the sea' }))
  expect(await isOpen(id)).toBe(false)
})

it('the same person closes the same thing so only once, whatever they do in between, and is still heard', async () => {
  const { world, meera } = family
  const { id, caseId } = await justLetThrough()
  must(await report(meera.call, postOf(id), 'child_sexual'))
  await letThrough(caseId)
  expect(await isOpen(id)).toBe(true)
  const sent = world.email.sent.length
  for (const category of ['child_sexual', 'violence'] as const) {
    await takesBack(meera)
    expect(await isOpen(id)).toBe(true)
    must(await report(meera.call, postOf(id), category))
    expect(await isOpen(id)).toBe(true)
  }
  // As something more serious than before.
  must(await report(meera.call, postOf(id), 'child_sexual'))
  expect(await isOpen(id)).toBe(true)
  expect((await onlyCase(admins.first.call)).id).toBe(caseId)
  expect(world.email.sent).toHaveLength(sent + 2)
})

it('after that, somebody else still closes it once', async () => {
  const { meera, appa, arjun } = family
  const { id, caseId } = await justLetThrough()
  must(await report(meera.call, postOf(id), 'child_sexual'))
  await letThrough(caseId)
  must(await report(appa.call, postOf(id), 'child_sexual'))
  await family.world.settle()
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held' } })
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
})

it('once it says something else, the same person is heard as if for the first time', async () => {
  const { meera, arjun } = family
  const { id, caseId } = await justLetThrough()
  must(await report(meera.call, postOf(id), 'child_sexual'))
  await letThrough(caseId)
  must(await changePost(arjun.call, id, { text: 'Only the sea' }))
  expect(await isOpen(id)).toBe(true)
  await takesBack(meera)
  must(await report(meera.call, postOf(id), 'child_sexual'))
  expect(await isOpen(id)).toBe(false)
})

it('every other report changes nothing about what an admin let through', async () => {
  const { meera, appa, arjun } = family
  const { id } = await justLetThrough()
  must(await report(meera.call, postOf(id), 'intimate'))
  must(await report(appa.call, postOf(id), 'violence'))
  await family.world.settle()
  expect(must(await seePost(arjun.call, id))).not.toHaveProperty('check')
})

it('the same picture closes again with it, and opens with it', async () => {
  const { meera, world } = family
  const share = async () => {
    const { postId } = await picturePost(family, 'Mangoes')
    await world.settle()
    return postId
  }
  const [one, other] = [await share(), await share()]
  must(await report(meera.call, postOf(one), 'child_sexual'))
  await world.settle()
  const caseId = must(await seeCases(admins.first.call)).items[0]?.id ?? ''
  await letThrough(caseId)
  for (const id of [one, other]) expect(await isOpen(id)).toBe(true)
  // Somebody who hasn't said so before.
  must(await report(family.appa.call, postOf(one), 'child_sexual'))
  await world.settle()
  expect(must(await seePost(family.arjun.call, other))).toMatchObject({ check: { status: 'held' } })
  await letThrough(caseId)
  await world.settle()
  expect(must(await seePost(family.arjun.call, other))).not.toHaveProperty('check')
})

it('a name keeps its own rule: one report alone doesn’t take it away', async () => {
  const { arjun, meera, appa } = family
  must(await updateProfile(arjun.call, { name: 'Arjun the Great', language: 'en-IN', city: null, timeZone: null }))
  await family.world.settle()
  const named = { kind: 'person', id: arjun.id } as const
  const nameSeen = async () => {
    await family.world.settle()
    const { rows } = await family.world.db.query<{ name: string }>('select name from person where id = $1', [arjun.id])
    return rows[0]?.name
  }
  must(await report(meera.call, named, 'child_sexual'))
  expect(await nameSeen()).toBe('Arjun the Great')
  must(await report(appa.call, named, 'violence'))
  expect(await nameSeen()).not.toBe('Arjun the Great')
  await letThrough((await onlyCase(admins.first.call)).id)
  expect(await nameSeen()).toBe('Arjun the Great')
  await takesBack(meera)
  must(await report(meera.call, named, 'child_sexual'))
  expect(await nameSeen()).toBe('Arjun the Great')
})

it('changing something disputed and changing it back opens nothing', async () => {
  const { arjun } = family
  const id = await heldPost(family)
  const { text } = must(await seePost(arjun.call, id)) as { text: string }
  must(await dispute(arjun.call, postOf(id)))
  must(await changePost(arjun.call, id, { text: 'Only the sea' }))
  await family.world.settle()
  must(await changePost(arjun.call, id, { text }))
  expect(await isOpen(id)).toBe(false)
  expect((await onlyCase(admins.first.call)).decision).toBe('waiting')
})

it('a decision names what the admin saw, and the records say what was closed and for how long', async () => {
  await disputedPost(family)
  const { id: caseId, version } = await onlyCase(admins.first.call)
  const old = { caseId: caseId as never, decision: 'open', version: version - 1 } as const
  expect(await admins.first.call('decideCase', old)).toEqual({ ok: false, error: 'look_again' })
  must(await shutDown(admins.first.call, caseId, 'account', 'now'))
  must(await shutDown(admins.second.call, caseId, 'circle', 'good'))
  const shut = must(await seeRecords(admins.first.call)).items.filter(({ did }) => did === 'shut')
  expect(shut.map(({ of, forGood }) => ({ of, forGood }))).toEqual(
    expect.arrayContaining([
      { of: 'account', forGood: false },
      { of: 'circle', forGood: true },
    ]),
  )
  const looked = must(await seeRecords(admins.first.call)).items.find(({ did }) => did === 'came_in')
  expect(looked).toMatchObject({ of: null, forGood: null })
})

it('repeating a dispute never makes an admin look again', async () => {
  const id = await disputedPost(family)
  const { version } = await onlyCase(admins.first.call)
  for (let time = 0; time < 3; time++) must(await dispute(family.arjun.call, postOf(id)))
  expect((await onlyCase(admins.first.call)).version).toBe(version)
})

it('what was told for an admin’s own child is not theirs to decide', async () => {
  const { world, arjun, appa, meera, circle } = family
  const child = must(await createChild(arjun.call, circle))
  const answer = await tells(appa, arjun, await asks(arjun, circle, appa, 'Why is the sea salty?', child.id))
  await world.settle()
  must(await report(meera.call, { kind: 'turn', id: answer }, 'child_sexual'))
  world.change({ admins: [admins.first.id, arjun.id] })
  must(await startAdmin(arjun.call))
  const theirs = await onlyCase(arjun.call)
  expect(theirs.mayDecide).toBe(false)
  expect(await decide(arjun.call, theirs.id, 'open')).toEqual({ ok: false, error: 'not_yours_to_decide' })
  expect((await onlyCase(admins.first.call)).mayDecide).toBe(true)
})
