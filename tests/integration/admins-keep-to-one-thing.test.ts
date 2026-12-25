import { afterEach, beforeEach, expect, it } from 'vitest'
import { newPerson, send } from '../support/circles'
import { newPhone } from '../support/software-passkey'
import { must } from '../support/people'
import { proofBy, startAccount, finishAccount } from '../support/passkeys'
import {
  admin,
  askWho,
  CHILD,
  decide,
  dispute,
  disputedPost,
  DOUBTFUL,
  heldPost,
  holdBack,
  lookAt,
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
  takeBackReport,
  takeOrder,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, deletePost, seePost, seesIn, writes } from '../support/timelines'

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('nobody else can tell from any kind of request that there are admins', async () => {
  const { world, arjun } = family
  await admin(world)
  const text = async (answer: Response) => [answer.status, [...answer.headers], await answer.text()]
  const cookie = world.cookieOf(arjun.call)
  const tries: [string, Record<string, string>, string?][] = [
    ['GET', {}],
    ['PATCH', { cookie }],
    ['POST', { cookie, origin: 'https://evil.test' }, '{}'],
    ['POST', { cookie, 'content-type': 'text/plain' }, 'x'],
    ['POST', { cookie, 'x-anvaya-link': 'no such link' }, '{}'],
    ['POST', { cookie: '__Host-admin=guessed', 'content-type': 'application/json' }, '{}'],
  ]
  for (const [method, headers, body] of tries) {
    const nowhere = await text(await world.send(method, '/nowhere', headers, body))
    for (const path of ['/admin', '/admin/sessions', '/admin/cases', '/admin/anything']) {
      expect(await text(await world.send(method, path, headers, body)), `${method} ${path}`).toEqual(nowhere)
    }
  }
})

it('without the setting nobody is an admin, whatever they prove', async () => {
  const { arjun } = family
  expect(await startAdmin(arjun.call)).toEqual(NOT_FOUND)
  expect(await seeCases(arjun.call)).toEqual(NOT_FOUND)
})

it('a passkey proves it too, and only one that was asked for this', async () => {
  const { world } = family
  const [call, phone] = [world.browser(), newPhone()]
  const { options } = must(await startAccount(call, 'Kamala'))
  const { person } = must(await finishAccount(call, 'Kamala', await phone.create(options)))
  world.change({ admins: [person.id] })
  const other = await proofBy({ call, phone }, 'close_account')
  expect(await send(call, 'startAdmin', { proof: other })).toMatchObject({ error: 'wrong_credentials' })
  must(await send(call, 'startAdmin', { proof: await proofBy({ call, phone }, 'be_admin') }))
  must(await seeCases(call))
  must(await send(call, 'endAdmin', {}))
  expect(await seeCases(call)).toEqual(NOT_FOUND)
})

it('a child case only says that it is there, opens in a second step, and outlives the post', async () => {
  const { world, arjun } = family
  const { call } = await admin(world)
  const { postId } = await picturePost(family, CHILD)
  await world.settle()
  const { id, why, reasons } = await onlyCase(call)
  expect({ why, reasons }).toEqual({ why: 'child', reasons: [] })
  expect(await lookAt(call, id)).toMatchObject({ error: 'invalid_request' })
  const looks = async () => must(await seeRecords(call)).items.filter(({ did }) => did === 'looked').length
  expect(await looks()).toBe(0)

  must(await deletePost(arjun.call, postId))
  await world.cleanUp()
  const seen = must(
    await send<{ words: string; files: object[] }>(call, 'lookAtCase', { caseId: id, mayShowAChild: true }),
  )
  expect(seen).toMatchObject({ words: 'Look at this', files: [{ kind: 'picture' }] })
  expect(await looks()).toBe(1)
  expect(must(await askWho(call, id, 'child_in_danger')).people).toMatchObject([{ as: 'Person A', name: 'Arjun' }])
  must(await decide(call, id, 'closed'))
  expect(must(await seeCases(call)).items).toEqual([])
})

it('what its author changes or deletes waits for nobody, and an old case opens nothing new', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const id = await disputedPost(family)
  const old = await onlyCase(call)
  must(await changePost(arjun.call, id, { text: `Something worse ${DOUBTFUL}` }))
  await world.settle()
  expect(must(await seeCases(call)).items).toEqual([])
  expect(await lookAt(call, old.id)).toEqual(NOT_FOUND)
  expect(await decide(call, old.id, 'open')).toEqual(NOT_FOUND)
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)

  must(await dispute(arjun.call, postOf(id)))
  expect((await onlyCase(call)).id).not.toBe(old.id)
  must(await deletePost(arjun.call, id))
  expect(must(await seeCases(call)).items).toEqual([])
  expect(await seeCase(call, old.id)).toEqual(NOT_FOUND)
})

it('what an admin closed stays closed when its author goes back to it', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const id = await writes(arjun.call, 'By order', [family.circle])
  must(await takeOrder(call, postOf(id)))
  for (const text of ['Good morning', 'By order']) {
    must(await changePost(arjun.call, id, { text }))
    await world.settle()
  }
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
})

it('one report about a child waits for an admin, and nothing its author does ends that', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const id = await writes(arjun.call, 'Look at this', [family.circle])
  must(await report(meera.call, postOf(id), 'child_sexual'))
  const { id: caseId } = await onlyCase(call)
  const looksHeld = async () => {
    await world.settle()
    expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held', about: null } })
    expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  }
  await looksHeld()
  must(await changePost(arjun.call, id, { text: 'Only the sea' }))
  await looksHeld()
  // Asking twice while it waits uses up only one of their two.
  for (const { call: theirs } of [arjun, arjun]) must(await dispute(theirs, postOf(id)))
  must(await changePost(arjun.call, id, { text: 'Only the sky' }))
  await looksHeld()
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

it('what an admin let through stays, also when somebody then says that it is about a child', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const id = await disputedPost(family)
  must(await decide(call, (await onlyCase(call)).id, 'open'))
  must(await report(meera.call, postOf(id), 'child_sexual'))
  await world.settle()
  expect(must(await seePost(arjun.call, id))).not.toHaveProperty('check')
  expect(must(await seeCases(call)).items).toEqual([])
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

it('taking a report back opens nothing that an admin closed', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const id = await writes(arjun.call, 'By order', [family.circle])
  must(await report(meera.call, postOf(id), 'violence'))
  must(await takeOrder(call, postOf(id)))
  const [mine] = must(await seeReports(meera.call)).items
  const release = holdBack(family)
  must(await changePost(arjun.call, id, { text: 'Other words' }))
  must(await changePost(arjun.call, id, { text: 'By order' }))
  must(await takeBackReport(meera.call, mine?.id ?? ''))
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  release()
  await world.settle()
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
})

it('whoever takes their report back still decides nothing about it', async () => {
  const { world, arjun, meera } = family
  const { postId } = await picturePost(family, 'the sea [[judge:hold]]')
  must(await report(meera.call, postOf(postId), 'intimate'))
  world.change({ admins: [meera.id] })
  must(await startAdmin(meera.call))
  const { id } = await onlyCase(meera.call)
  const [mine] = must(await seeReports(meera.call)).items
  must(await takeBackReport(meera.call, mine?.id ?? ''))
  expect(await decide(meera.call, id, 'open')).toMatchObject({ error: 'not_yours_to_decide' })
  expect(must(await seePost(meera.call, postId)).id).toBe(postId)

  // Nor can they take an order about what is theirs, or what they reported.
  const own = await writes(meera.call, 'Mine', [family.circle])
  expect(await takeOrder(meera.call, postOf(own))).toMatchObject({ error: 'not_yours_to_decide' })
  expect(await seesIn(arjun.call, family.circle)).toContain('Mine')
  must(await seeCases(meera.call))
})

it('sends an admin a few messages a day at most', async () => {
  const { world, arjun } = family
  await admin(world)
  for (let one = 0; one < 7; one++)
    must(await dispute(arjun.call, postOf(await heldPost(family, `${String(one)} ${DOUBTFUL}`))))
  await world.settle()
  expect(world.email.sent).toHaveLength(5)
})

it('an order works for names, and for words that nobody ever looked at', async () => {
  const { world, arjun, meera, circle } = family
  const { call } = await admin(world)
  await newPerson(world, 'Somebody')
  expect(must(await takeOrder(call, { kind: 'person', id: arjun.id }))).toMatchObject({ why: 'order' })
  const members = must(await meera.call('seeCircle', { circleId: circle.id })).members
  expect(members.find(({ id: one }) => one === arjun.id)?.name).toBe('?')
  const id = await writes(arjun.call, 'From before', [circle])
  await world.db.query('delete from safety_check where post_id = $1', [id])
  must(await takeOrder(call, postOf(id)))
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
})
