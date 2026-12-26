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
  openAgain,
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
  shutDown,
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

it('an order about somebody without an account is about them, and never about whoever typed their name', async () => {
  const { world, arjun, circle } = family
  const { call } = await admin(world)
  const { rows } = await world.db.query<{ id: string }>(
    `with made as (insert into person (name, language) values ('Paati', 'ta-IN') returning id),
          place as (insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from made),
          looked as (insert into safety_check (person_id, author_id, content, status) select id, $2, '', 'fine' from made)
     select id from made`,
    [circle.id, arjun.id],
  )
  const id = rows[0]?.id ?? ''
  const { id: caseId } = must(await takeOrder(call, { kind: 'person', id }))
  expect(must(await askWho(call, caseId)).people).toEqual([
    { as: 'Person A', personId: id, name: 'Paati', email: null },
  ])
  must(await shutDown(call, caseId, 'account', 'now'))
  expect(await arjun.call('seeCircles', {})).toMatchObject({ ok: true })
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
  // The last one says that more is waiting.
  expect(world.email.sent.map(({ subject }) => subject.startsWith('More'))).toEqual([
    false,
    false,
    false,
    false,
    false,
    true,
  ])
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

it('opening an account again opens the one that was closed, also when the case is about somebody else by then', async () => {
  const { world, arjun, meera } = family
  const { call } = await admin(world)
  await disputedPost(family)
  const { id: caseId } = await onlyCase(call)
  must(await shutDown(call, caseId, 'account', 'now'))
  await world.db.query('update admin_case set author_id = $2 where id = $1', [caseId, meera.id])
  expect(await shutDown(call, caseId, 'account', 'now')).toEqual(NOT_FOUND)
  must(await openAgain(call, caseId, 'account'))
  const { rows } = await world.db.query('select 1 from person where id = $1 and shut_at is null', [arjun.id])
  expect(rows).toHaveLength(1)
})
