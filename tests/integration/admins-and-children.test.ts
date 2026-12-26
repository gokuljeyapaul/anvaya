import { afterEach, beforeEach, expect, it } from 'vitest'
import { send } from '../support/circles'
import { must } from '../support/people'
import {
  admin,
  askWho,
  CHILD,
  decide,
  dispute,
  disputedPost,
  holdBack,
  NOT_FOUND,
  onlyCase,
  picturePost,
  postOf,
  report,
  safeFamily,
  takeOrder,
  seeCases,
  twoAdmins,
} from '../support/safety'
import type { Someone } from '../support/circles'
import type { Checked, SafeFamily } from '../support/safety'
import { changePost, deletePost, seePost, seesIn, writes } from '../support/timelines'

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('one report about a child waits for an admin, and nothing its author does ends that', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const id = await writes(arjun.call, 'Look at this', [family.circle])
  must(await report(meera.call, postOf(id), 'child_sexual'))
  const { id: caseId } = await onlyCase(call)
  const looksHeld = async (status = 'held') => {
    await world.settle()
    expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status, about: null } })
    expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  }
  await looksHeld()
  must(await changePost(arjun.call, id, { text: 'Only the sea' }))
  await looksHeld()
  // Asking twice while it waits uses up only one of their two.
  for (const { call: theirs } of [arjun, arjun]) must(await dispute(theirs, postOf(id)))
  must(await changePost(arjun.call, id, { text: 'Only the sky' }))
  // The same word as for anything else that is disputed.
  await looksHeld('disputed')
  must(await decide(call, caseId, 'closed'))
  must(await changePost(arjun.call, id, { text: 'Only the moon' }))
  await looksHeld()
  must(await dispute(arjun.call, postOf(id)))
  expect((await onlyCase(call)).id).toBe(caseId)

  // What they said meanwhile is looked at before anybody sees it.
  const release = holdBack(family)
  must(await decide(call, caseId, 'open'))
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  release()
  await world.tick()
  await world.settle()
  expect(must(await seesIn(arjun.call, family.circle).then((data) => ({ ok: true as const, data })))).toContain(
    'Only the moon',
  )
})

it('what an admin let through stays when somebody says that it is about a child, and both admins hear of that', async () => {
  const { world, arjun, meera, appa } = family
  const { first, second } = await twoAdmins(world)
  const id = await disputedPost(family)
  const { id: caseId } = await onlyCase(first.call)
  must(await decide(first.call, caseId, 'open'))
  await world.settle()
  const sent = world.email.sent.length
  must(await report(meera.call, postOf(id), 'child_sexual'))
  await world.settle()
  expect(must(await seePost(arjun.call, id))).not.toHaveProperty('check')
  expect(await seePost(appa.call, id)).toMatchObject({ ok: true })
  expect(world.email.sent).toHaveLength(sent + 2)
  expect(await onlyCase(second.call)).toMatchObject({ id: caseId, why: 'child', decision: 'waiting' })
  expect((await world.db.query('select 1 from child_case where thing_id = $1', [id])).rows).toHaveLength(1)

  // Meanwhile others can't close it either, and once it says something else nobody has let that through.
  must(await report(appa.call, postOf(id), 'intimate'))
  await world.settle()
  expect(must(await seePost(arjun.call, id))).not.toHaveProperty('check')
  must(await decide(second.call, caseId, 'closed'))
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held', about: null } })
})

it('a picture that two reported so can be shared again once an admin has let it through', async () => {
  const { world, arjun, meera, appa } = family
  const { call } = await admin(world)
  const share = async () => {
    const { postId } = await picturePost(family, 'Mangoes')
    await world.settle()
    return postId
  }
  const copies = [await share(), await share()] as const
  const reports = [meera, appa].map((one, at) => report(one.call, postOf(copies[at] ?? ''), 'child_sexual'))
  for (const done of await Promise.all(reports)) must(done)
  await world.settle()
  const looksOf = async (id: string) => must(await seePost(arjun.call, id))
  const other = await share()
  expect(await looksOf(other)).toMatchObject({ check: { status: 'held' } })

  const cases = must(await seeCases(call)).items
  expect(cases).toHaveLength(2)
  for (const { id } of cases) {
    // The other one still holds the same file.
    expect(await looksOf(await share())).toMatchObject({ check: { status: 'held' } })
    must(await decide(call, id, 'open'))
    await world.settle()
  }
  for (const id of [...copies, other, await share()]) expect(await looksOf(id)).not.toHaveProperty('check')
})

it('changed since an admin let it through, it closes at once when it is reported as being about a child', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const id = await disputedPost(family)
  must(await decide(call, (await onlyCase(call)).id, 'open'))
  must(await changePost(arjun.call, id, { text: 'Only the sea' }))
  await world.settle()
  must(await report(meera.call, postOf(id), 'child_sexual'))
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held' } })
  expect(await onlyCase(call)).toMatchObject({ why: 'child' })
})

it('a dispute opens the picture for nobody, its author included', async () => {
  const { world, arjun, meera } = family
  const { postId, mediaId } = await picturePost(family, 'Mangoes')
  await world.settle()
  const opens = () => arjun.call('seeMedia', { mediaId })
  must(await opens())
  must(await report(meera.call, postOf(postId), 'intimate'))
  expect(await opens()).toMatchObject({ ok: false })
  must(await dispute(arjun.call, postOf(postId)))
  expect(await opens()).toMatchObject({ ok: false })
})

it('its author reads the same of two reports as of one about a child, before and after a dispute', async () => {
  const { world, arjun, meera, appa, circle } = family
  await admin(world)
  const [mild, child] = [await writes(arjun.call, 'One', [circle]), await writes(arjun.call, 'Two', [circle])]
  for (const { call } of [meera, appa]) must(await report(call, postOf(mild), 'violence'))
  must(await report(meera.call, postOf(child), 'child_sexual'))
  const checks = async () => {
    await world.settle()
    const seen = [must(await seePost(arjun.call, mild)), must(await seePost(arjun.call, child))]
    return seen.map((post) => (post as { check?: object }).check)
  }
  const [one, other] = await checks()
  expect(other).toEqual(one)
  for (const id of [mild, child]) expect(await dispute(arjun.call, postOf(id))).toMatchObject({ ok: true })
  const [later, laterOther] = await checks()
  expect(later).toMatchObject({ status: 'disputed' })
  expect(laterOther).toEqual(later)
})

it('something about a child that was deleted before anybody had looked still becomes a case', async () => {
  const { world, arjun } = family
  const { call } = await admin(world)
  const release = holdBack(family)
  const { postId } = await picturePost(family, CHILD)
  must(await deletePost(arjun.call, postId))
  release()
  await world.tick()
  await world.settle()
  const { id, why } = await onlyCase(call)
  expect(why).toBe('child')
  const seen = must(await send<{ files: object[] }>(call, 'lookAtCase', { caseId: id, mayShowAChild: true }))
  expect(seen.files).toHaveLength(1)
  expect(must(await askWho(call, id, 'police_report')).people).toMatchObject([{ name: 'Arjun' }])
})

it('an order closes copies of the same picture too, and undoing it takes away only what it closed', async () => {
  const { world, arjun } = family
  const { first, second } = await twoAdmins(world)
  const share = async (seen: string) => {
    const { postId } = await picturePost(family, seen)
    await world.settle()
    return postId
  }
  const checkOf = async (id: string) => (must(await seePost(arjun.call, id)) as Checked).check
  const [ordered, copy] = [await share('Mangoes'), await share('Mangoes')]
  const orders = []
  for (const id of [ordered, copy]) {
    orders.push(must(await takeOrder(first.call, postOf(id))).id)
    await world.settle()
    // What was open closes too, and nobody is told that there may be a child in it.
    expect(await checkOf(copy)).toMatchObject({ status: 'held', about: null })
    expect(await checkOf(await share('Mangoes'))).toMatchObject({ status: 'held', about: null })
  }
  expect((await world.db.query('select 1 from child_case')).rows).toEqual([])
  expect(await checkOf(await share('Jackfruit'))).toBeUndefined()

  const isHeld = [true, false]
  for (const [at, id] of orders.entries()) {
    must(await decide(second.call, id, 'open'))
    await world.settle()
    expect((await checkOf(await share('Mangoes'))) !== undefined).toBe(isHeld[at])
  }
})

it('what an admin let through closes when an order comes about a copy of it later, and opens when that is undone', async () => {
  const { world, arjun, meera } = family
  const { first, second } = await twoAdmins(world)
  const share = async () => {
    const { postId } = await picturePost(family, 'Mangoes')
    await world.settle()
    return postId
  }
  const [id, copy] = [await share(), await share()]
  must(await report(meera.call, postOf(id), 'child_sexual'))
  must(await decide(first.call, (await onlyCase(first.call)).id, 'open'))
  await world.settle()
  const { id: order } = must(await takeOrder(first.call, postOf(copy)))
  await world.settle()
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held', about: null } })
  must(await decide(second.call, order, 'open'))
  await world.settle()
  expect(must(await seePost(arjun.call, id))).not.toHaveProperty('check')
})

it('an admin takes back what one report did to a picture, also once its author has deleted what was reported', async () => {
  const { world, arjun, meera, appa } = family
  const { call } = await admin(world)
  const share = async (by: Someone = arjun) => {
    const { postId } = await picturePost(family, 'Mangoes', by)
    await world.settle()
    return postId
  }
  const id = await share()
  must(await report(meera.call, postOf(id), 'child_sexual'))
  await world.settle()
  expect(must(await seePost(arjun.call, await share()))).toMatchObject({ check: { status: 'held' } })
  expect(must(await seePost(appa.call, await share(appa)))).toMatchObject({ check: { status: 'held' } })
  must(await deletePost(arjun.call, id))

  must(await decide(call, (await onlyCase(call)).id, 'open'))
  await world.settle()
  expect(must(await seePost(arjun.call, await share()))).not.toHaveProperty('check')
  expect(must(await seePost(appa.call, await share(appa)))).not.toHaveProperty('check')
})
