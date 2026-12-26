import { afterEach, beforeEach, expect, it } from 'vitest'
import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { newPerson, PASSWORD } from '../support/circles'
import { hoursPass } from '../support/events'
import { must } from '../support/people'
import { answerTo } from '../support/requests'
import {
  admin,
  askWho,
  BAD,
  badPicture,
  casesOf,
  CHILD,
  decide,
  dispute,
  disputedPost,
  DOUBTFUL,
  heldPost,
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
  startAdmin,
  takeOrder,
  WAR,
} from '../support/safety'
import { changePost, seePost, seesIn, writes } from '../support/timelines'
import type { Checked, SafeFamily } from '../support/safety'

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('22.1 an author can dispute what is held, once and once more, and lets an admin see that one thing', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  const id = await heldPost(family)
  expect(await casesOf(call)).toEqual([])
  expect(await arjun.call('dispute', { what: postOf(id), letsAnAdminSeeIt: false as never })).toMatchObject({
    error: 'invalid_request',
  })
  expect(await dispute(meera.call, postOf(id))).toEqual(NOT_FOUND)

  for (const times of [1, 2, 3]) {
    must(await dispute(arjun.call, postOf(id)))
    must(await dispute(arjun.call, postOf(id)))
    const waiting = await casesOf(call)
    expect(waiting, `dispute ${String(times)}`).toHaveLength(times === 3 ? 0 : 1)
    const { check } = must(await seePost(arjun.call, id)) as Checked
    expect(check?.status).toBe(times === 3 ? 'held' : 'disputed')
    for (const one of waiting) must(await decide(call, one.id, 'closed'))
  }
  // Changing it is a fresh start.
  must(await changePost(arjun.call, id, { text: 'The jackfruit' }))
  await world.settle()
  expect(must(await seePost(meera.call, id)).text).toBe('The jackfruit')
})

it('22.2 an admin is somebody the settings name, for 15 minutes after a fresh proof, and that opens no family', async () => {
  const { world, arjun, circle } = family
  const id = await disputedPost(family)
  const lakshmi = await newPerson(world, 'Lakshmi')
  expect(await startAdmin(lakshmi.call)).toEqual(NOT_FOUND)
  world.change({ admins: [lakshmi.id] })
  expect(await seeCases(lakshmi.call)).toEqual(NOT_FOUND)
  expect(await startAdmin(lakshmi.call, 'not-her-password')).toMatchObject({ error: 'wrong_credentials' })

  const before = world.cookieOf(lakshmi.call)
  must(await startAdmin(lakshmi.call))
  const session = world.cookieOf(lakshmi.call)
  expect(session).toBe(before)
  const adminSession = (world.cookiesOf(lakshmi.call).split('; ') as (string | undefined)[]).find((one) =>
    one?.startsWith('__Host-admin='),
  )
  if (!adminSession) throw new Error('No session of an admin')
  expect(await casesOf(lakshmi.call)).toHaveLength(1)
  expect(await lakshmi.call('seeCircle', { circleId: circle.id })).toEqual(NOT_FOUND)
  expect(await seePost(lakshmi.call, id)).toEqual(NOT_FOUND)
  // Neither session does the work of the other.
  expect((await world.send('GET', '/circles', { cookie: adminSession })).status).toBe(401)
  expect((await world.send('GET', '/admin/cases', { cookie: session })).status).toBe(404)
  expect((await world.send('GET', '/admin/cases', { cookie: adminSession })).status).toBe(200)

  // Taking somebody off the list works at once.
  world.change({ admins: [arjun.id] })
  expect(await seeCases(lakshmi.call)).toEqual(NOT_FOUND)
  world.change({ admins: [lakshmi.id] })
  await hoursPass(world.db, 0.27, ['admin_session'])
  expect(await seeCases(lakshmi.call)).toEqual(NOT_FOUND)
})

it('22.3 to everybody else, every address of the admins looks as if it were not there', async () => {
  const { world, arjun } = family
  const { call } = await admin(world)
  await disputedPost(family)
  const { id: caseId } = await onlyCase(call)
  const names = Object.entries<Endpoint>(contract).flatMap(([name, { path }]) =>
    path.startsWith('/admin') ? [name] : [],
  )
  expect(names.length).toBeGreaterThan(8)
  const proof = { password: PASSWORD }
  const inputs = { caseId, of: 'account', for: 'now', decision: 'open', because: 'court_order', proof }
  const nowhere = await world.send('GET', '/nowhere', {})
  for (const name of names) {
    for (const somebody of [arjun.call, world.browser()]) {
      if (name === 'startAdmin' && somebody !== arjun.call) continue
      const answer = await answerTo(world, somebody, name, inputs)
      expect([name, answer.status, await answer.text()]).toEqual([name, 404, await nowhere.clone().text()])
    }
  }
  expect(await onlyCase(call)).toMatchObject({ decision: 'waiting', closures: [] })
})

it('22.4 the list says only what is needed to decide, and nothing about whose it is', async () => {
  const { world, arjun, meera, circle } = family
  const { call } = await admin(world)
  await heldPost(family, `Once before ${BAD}`)
  const id = await disputedPost(family)
  const { items } = must(await seeCases(call))
  expect(items).toEqual([
    {
      id: expect.any(String) as string,
      kind: 'post',
      why: 'disputed',
      about: 'threats',
      reasons: expect.any(Array) as string[],
      openedAt: expect.any(String) as string,
      decision: 'waiting',
      version: expect.any(Number) as number,
      stillClosed: false,
      heldBefore: 1,
      mayDecide: true,
      inYourCircle: false,
      closures: [],
    },
  ])
  const shown = JSON.stringify([items, must(await seeCase(call, items[0]?.id ?? ''))])
  const PRIVATE = ['Arjun', 'arjun@', 'Raman family', 'jackfruit', id, arjun.id, meera.id, circle.id]
  for (const secret of PRIVATE) expect(shown).not.toContain(secret)
})

it('22.5 no admin hears of anything else but a child case, something serious that was reported, and an order', async () => {
  const { world, arjun, meera, circle } = family
  const { call } = await admin(world)
  await heldPost(family)
  const mild = await writes(arjun.call, 'We sold the house', [circle])
  must(await report(meera.call, postOf(mild)))
  await world.settle()
  expect(await casesOf(call)).toEqual([])

  await picturePost(family, CHILD)
  await world.settle()
  expect((await casesOf(call)).map(({ why }) => why)).toEqual(['child'])
  const { postId } = await picturePost(family, 'the sea [[judge:hold]]')
  must(await report(meera.call, postOf(postId), 'intimate'))
  await world.settle()
  expect((await casesOf(call)).map(({ why }) => why).toSorted()).toEqual(['child', 'reported'])

  const ordered = await writes(arjun.call, 'By order', [circle])
  const taken = must(await takeOrder(call, postOf(ordered)))
  expect(taken).toMatchObject({ why: 'order', decision: 'closed' })
  expect(await seePost(meera.call, ordered)).toEqual(NOT_FOUND)
  expect(await takeOrder(call, postOf(crypto.randomUUID()))).toEqual(NOT_FOUND)
})

it('22.6 looking shows that one thing and nothing around it', async () => {
  const { world, arjun, circle } = family
  const { call } = await admin(world)
  await writes(arjun.call, 'Another post', [circle])
  await disputedPost(family)
  const { id } = await onlyCase(call)
  const seen = must(await lookAt(call, id))
  expect(seen).toEqual({ words: WAR, files: [], earlier: [] })

  const { postId } = await picturePost(family, DOUBTFUL)
  await world.settle()
  must(await dispute(arjun.call, postOf(postId)))
  const other = (await casesOf(call)).find((one) => one.id !== id)
  const { files } = must(await lookAt(call, other?.id ?? ''))
  expect(files).toHaveLength(1)
  const opened = await world.files.open(files[0]?.url ?? '')
  expect(opened?.bytes.length).toBeGreaterThan(badPicture('').length / 4)
  expect(await lookAt(call, crypto.randomUUID())).toEqual(NOT_FOUND)
})

it('22.7 whose it is can be asked only in a child case or for an order, with a reason', async () => {
  const { world, arjun, circle } = family
  const { call } = await admin(world)
  await disputedPost(family)
  const { id } = await onlyCase(call)
  expect(await askWho(call, id)).toEqual(NOT_FOUND)
  must(await decide(call, id, 'closed'))

  const order = must(await takeOrder(call, postOf(await writes(arjun.call, 'By order', [circle]))))
  expect(await askWho(call, order.id, 'because I want to')).toMatchObject({ error: 'invalid_request' })
  expect(must(await askWho(call, order.id)).people).toEqual([
    { as: 'Person A', personId: arjun.id, name: 'Arjun', email: 'arjun@example.com' },
  ])
  const { items } = must(await seeRecords(call))
  expect(items.filter(({ did }) => did === 'asked_who')).toMatchObject([{ caseId: order.id, because: 'court_order' }])
})

it('22.8 what an admin lets through appears, stays through later reports, and can be closed again', async () => {
  const { world, arjun, meera, appa, circle } = family
  const { call } = await admin(world)
  const id = await disputedPost(family)
  const { id: caseId } = await onlyCase(call)
  must(await decide(call, caseId, 'open'))
  expect(await seesIn(meera.call, circle)).toEqual([WAR])
  expect(must(await seePost(arjun.call, id))).not.toHaveProperty('check')

  for (const { call: reads } of [meera, appa]) must(await report(reads, postOf(id)))
  await world.settle()
  expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
  // Hidden only from the two who reported it.
  const cousin = await newPerson(world, 'Diya')
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    circle.id,
    cousin.id,
  ])
  expect(await seesIn(cousin.call, circle)).toEqual([WAR])

  must(await decide(call, caseId, 'closed'))
  expect(await seesIn(cousin.call, circle)).toEqual([])
})
