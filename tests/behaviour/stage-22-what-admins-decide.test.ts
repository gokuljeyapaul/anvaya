import { afterEach, beforeEach, expect, it } from 'vitest'
import { PASSWORD } from '../support/circles'
import { must } from '../support/people'
import {
  admin,
  casesOf,
  CHILD,
  decide,
  dispute,
  disputedPost,
  DOUBTFUL,
  found,
  heldPost,
  lookAt,
  NOT_FOUND,
  onlyCase,
  openAgain,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeCase,
  seeRecords,
  shutDown,
  startAdmin,
  twoAdmins,
} from '../support/safety'
import { changePost, seePost, seesIn, writes } from '../support/timelines'
import type { SafeFamily } from '../support/safety'

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('22.9 nobody decides about what they made or reported, and being in the same circle is noted', async () => {
  const { world, arjun, meera } = family
  world.change({ admins: [arjun.id, meera.id] })
  for (const { call } of [arjun, meera]) must(await startAdmin(call))
  await disputedPost(family)
  const his = await onlyCase(meera.call)
  expect(his).toMatchObject({ mayDecide: true, inYourCircle: true })
  // For him there is no case at all, or he could tell what was reported from what is missing.
  expect(await casesOf(arjun.call)).toEqual([])
  expect(await seeCase(arjun.call, his.id)).toEqual(NOT_FOUND)
  expect(await decide(arjun.call, his.id, 'open')).toEqual(NOT_FOUND)
  expect(await shutDown(arjun.call, his.id, 'circle', 'now')).toEqual(NOT_FOUND)
  must(await decide(meera.call, his.id, 'open'))
  expect(must(await seeRecords(arjun.call)).items.map(({ did }) => did)).not.toContain('let_through')
  const { items } = must(await seeRecords(meera.call))
  expect(items[0]).toMatchObject({ did: 'let_through', by: meera.id, inTheirCircle: true })

  const { postId } = await picturePost(family, 'the sea')
  must(await report(meera.call, postOf(postId), 'intimate'))
  await world.settle()
  const reported = (await casesOf(meera.call)).find(({ why }) => why === 'reported')
  expect(reported).toMatchObject({ mayDecide: false })
  expect(await decide(meera.call, reported?.id ?? '', 'closed')).toMatchObject({ error: 'not_yours_to_decide' })
})

it('22.10 one admin can close an account or a circle for now, and only both can for good', async () => {
  const { world, arjun, meera, circle } = family
  const { first, second } = await twoAdmins(family.world)
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await shutDown(first.call, id, 'account', 'now'))
  expect(await arjun.call('seeProfile', {})).toMatchObject({ ok: false, error: 'sign_in_required' })
  const signIn = { email: 'arjun@example.com', password: PASSWORD }
  expect(await world.browser()('signIn', signIn)).toMatchObject({ ok: false })
  must(await openAgain(first.call, id, 'account'))
  must(await world.browser()('signIn', signIn))

  must(await shutDown(first.call, id, 'circle', 'good'))
  must(await shutDown(first.call, id, 'circle', 'good'))
  const states = async () => must(await seeCase(second.call, id)).closures
  expect(await states()).toEqual([{ of: 'circle', state: 'waits_for_the_other_admin' }])
  expect(await meera.call('seeCircle', { circleId: circle.id })).toEqual(NOT_FOUND)
  must(await shutDown(second.call, id, 'circle', 'good'))
  expect(await states()).toEqual([{ of: 'circle', state: 'for_good' }])
  expect(await openAgain(second.call, id, 'circle')).toEqual(NOT_FOUND)
})

it('22.11 every look and decision is written down, quotes nothing, and nobody can change or delete it', async () => {
  const { world } = family
  const { first, second } = await twoAdmins(family.world)
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await lookAt(first.call, id))
  must(await decide(first.call, id, 'closed'))
  must(await shutDown(first.call, id, 'circle', 'now'))
  const { items } = must(await seeRecords(second.call))
  const did = items.filter(({ by }) => by === first.id).map((one) => one.did)
  expect(did).toEqual(['shut', 'kept_closed', 'looked', 'came_in'])
  expect(JSON.stringify(items)).not.toMatch(/jackfruit|Arjun|Raman/i)
  for (const change of ['delete from admin_record', "update admin_record set did = 'came_in'"]) {
    await expect(world.db.query(change), change).rejects.toThrow()
  }
})

it('22.12 an admin gets a short message that something waits, and without any admin sharing still works', async () => {
  const { world, arjun, meera, circle } = family
  await disputedPost(family)
  await writes(arjun.call, 'The mangoes came', [circle])
  expect(await seesIn(meera.call, circle)).toEqual(['The mangoes came'])
  expect(world.email.sent).toEqual([])

  const lakshmi = await admin(world)
  const id = await heldPost(family, `Something else ${DOUBTFUL}`)
  must(await dispute(arjun.call, postOf(id)))
  await world.settle()
  expect(await casesOf(lakshmi.call)).toHaveLength(2)
  expect(world.email.sent.map(({ to }) => to)).toEqual(['lakshmi@example.com'])
  const [message] = world.email.sent
  const said = `${message?.subject ?? ''} ${message?.text ?? ''}`
  expect(said).not.toMatch(/arjun|raman|threat|post|jackfruit|something else/i)
  expect(await found(meera.call, circle)).not.toContain('jackfruit')
})

it('22.13 while a child case waits and after a no to it, nothing else opens what it is about', async () => {
  const { world, arjun, meera, appa, circle } = family
  const lakshmi = await admin(world)
  const id = await writes(arjun.call, `At the river ${CHILD}`, [circle])
  await world.settle()
  must(await changePost(arjun.call, id, { text: 'Mangoes' }))
  await world.settle()
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  const { id: caseId } = await onlyCase(lakshmi.call)
  must(await decide(lakshmi.call, caseId, 'closed'))
  await world.settle()
  must(await changePost(arjun.call, id, { text: 'Jackfruit' }))
  await world.settle()
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  must(await decide(lakshmi.call, caseId, 'open'))
  await world.settle()
  expect(must(await seePost(appa.call, id)).text).toBe('Jackfruit')
})
