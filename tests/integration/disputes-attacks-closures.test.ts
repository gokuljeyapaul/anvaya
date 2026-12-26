import { beforeEach, expect, it, vi } from 'vitest'
import { coreOf, newPerson, PASSWORD } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { appaAnswers, arjunAsksAppa, must, storyIn } from '../support/people'
import {
  admin,
  casesOf,
  CHILD,
  decide,
  dispute,
  disputedPost,
  NOT_FOUND,
  onlyCase,
  openAgain,
  postOf,
  report,
  safeFamily,
  seeCases,
  shutDown,
  startAdmin,
  takeBackReport,
  takeOrder,
  twoAdmins,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { deletePost, seePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let family: SafeFamily
let first: Someone
let second: Someone
beforeEach(async () => {
  family = await safeFamily()
  ;({ first, second } = await twoAdmins(family.world))
})

it('a circle that opens again still has somebody who runs it', async () => {
  const { arjun, meera, circle } = family
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  // While it is open, the only one who runs it can't close their account.
  expect(await closeAccount(arjun.call, { password: PASSWORD })).toMatchObject({ error: 'last_core_member' })
  must(await shutDown(first.call, id, 'circle', 'now'))
  await closeAccount(arjun.call, { password: PASSWORD })
  await openAgain(first.call, id, 'circle')
  expect((await coreOf(meera.call, circle)).length).toBeGreaterThan(0)
})

it('a circle that is closed for now loses nothing when the last of its people close their accounts or time passes (held)', async () => {
  const { world, arjun, meera, circle } = family
  const post = await writes(meera.call, 'The well', [circle])
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await shutDown(first.call, id, 'circle', 'now'))
  must(await closeAccount(family.appa.call, { password: PASSWORD }))
  await world.cleanUp()
  must(await openAgain(first.call, id, 'circle'))
  must(await seePost(arjun.call, post))
})

it('somebody without an account whose account an admin closed cannot go on with their private link', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  await world.settle()
  const admins = await twoAdmins(world)
  const { id } = must(await takeOrder(admins.first.call, { kind: 'person', id: asked.thread.teller.personId }))
  for (const { call } of [admins.first, admins.second]) must(await shutDown(call, id, 'account', 'good'))
  await appaAnswers(world, asked.linkUrl).catch(() => undefined)
  await world.settle()
  expect(await storyIn(asked).catch(() => 'nothing')).toBe('nothing')
})

it('a private link into a closed circle opens nothing (held)', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  await world.settle()
  const admins = await twoAdmins(world)
  const { turns } = must(await asked.arjun('seeThread', { threadId: asked.thread.id }))
  const { id } = must(await takeOrder(admins.first.call, { kind: 'turn', id: turns[0]?.id ?? '' }))
  must(await decide(admins.first.call, id, 'open'))
  must(await shutDown(admins.first.call, id, 'circle', 'now'))
  await expect(appaAnswers(world, asked.linkUrl)).rejects.toThrow()
})

it('an admin hears that something is said to be about a child, also after they had closed it for something else', async () => {
  const { world, arjun, meera, appa, circle } = family
  const post = await writes(arjun.call, 'We sold the house', [circle])
  for (const { call } of [meera, appa]) must(await report(call, postOf(post)))
  must(await dispute(arjun.call, postOf(post)))
  must(await decide(first.call, (await onlyCase(first.call)).id, 'closed'))
  must(await report(meera.call, postOf(post), 'child_sexual'))
  await world.settle()
  expect((await world.db.query('select 1 from child_case')).rows).toHaveLength(1)
  expect((await casesOf(first.call)).map(({ why }) => why)).toEqual(['child'])
})

it('taking reports back opens a post again, also when its author has disputed it, and there may be no admin', async () => {
  const { world, arjun, meera, appa, circle } = family
  world.change({ admins: [] })
  const seen: boolean[] = []
  for (const isDisputed of [false, true]) {
    const post = await writes(arjun.call, `Post ${String(isDisputed)}`, [circle])
    const reports = []
    for (const { call } of [meera, appa]) reports.push(must(await report(call, postOf(post))))
    if (isDisputed) must(await dispute(arjun.call, postOf(post)))
    must(await takeBackReport(meera.call, reports[0]?.id ?? ''))
    must(await takeBackReport(appa.call, reports[1]?.id ?? ''))
    await world.settle()
    seen.push((await seePost(meera.call, post)).ok)
  }
  expect(seen).toEqual([true, true])
})

it('every change of an admin and its line happen together or not at all (held)', async () => {
  const { world, arjun, circle } = family
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  const ordered = await writes(arjun.call, 'By order', [circle])
  const all = async () =>
    JSON.stringify(
      (
        await world.db.query(`select (select json_agg(c order by id) from admin_case c) as cases,
          (select json_agg(c) from admin_closure c) as closures, (select json_agg(c order by id) from safety_check c) as checks,
          (select json_agg(p.shut_at order by id) from person p) as people, (select json_agg(c.shut_at) from circle c) as circles,
          (select count(*) from admin_record) as lines`)
      ).rows,
    )
  const tries: [string, () => Promise<{ ok: boolean }>][] = [
    ['decide', () => decide(first.call, id, 'open')],
    ['shut account', () => shutDown(first.call, id, 'account', 'good')],
    ['shut circle', () => shutDown(first.call, id, 'circle', 'now')],
    ['order', () => takeOrder(first.call, postOf(ordered))],
    ['start', () => startAdmin(first.call)],
  ]
  for (const [name, work] of tries) {
    const before = await all()
    world.beforeQuery = (sql) => {
      if (sql.includes('insert into admin_record')) throw new Error('down')
    }
    expect((await work()).ok, name).toBe(false)
    world.beforeQuery = () => undefined
    expect(await all(), name).toBe(before)
  }
  must(await shutDown(first.call, id, 'account', 'now'))
  const before = await all()
  world.beforeQuery = (sql) => {
    if (sql.includes('insert into admin_record')) throw new Error('down')
  }
  expect((await openAgain(first.call, id, 'account')).ok).toBe(false)
  world.beforeQuery = () => undefined
  expect(await all()).toBe(before)
})

it('disputing what is not theirs, was never shared, is open or has gone does nothing (held)', async () => {
  const { world, arjun, meera, circle } = family
  const open = await writes(arjun.call, 'Good morning', [circle])
  const alone = await writes(arjun.call, `Only mine ${CHILD}`)
  const gone = await writes(arjun.call, 'Gone soon', [circle])
  must(await deletePost(arjun.call, gone))
  expect(await dispute(meera.call, postOf(open))).toEqual(NOT_FOUND)
  expect(await dispute(world.browser(), postOf(open))).toMatchObject({ error: 'sign_in_required' })
  for (const id of [alone, gone, crypto.randomUUID()]) expect(await dispute(arjun.call, postOf(id))).toEqual(NOT_FOUND)
  must(await dispute(arjun.call, postOf(open)))
  must(await seePost(meera.call, open))
  expect(await casesOf(first.call)).toEqual([])
})

it('an account that is closed gets in nowhere, and a new one named an admin starts with nothing (held)', async () => {
  const { world, arjun } = family
  await disputedPost(family)
  const { id } = await onlyCase(first.call)
  must(await shutDown(first.call, id, 'account', 'now'))
  expect(await arjun.call('seeCircles', {})).toMatchObject({ error: 'sign_in_required' })
  expect((await world.browser()('signIn', { email: 'arjun@example.com', password: PASSWORD })).ok).toBe(false)
  world.change({ admins: [arjun.id, second.id] })
  expect(await startAdmin(arjun.call)).toEqual(NOT_FOUND)
  const other = await newPerson(world, 'Diya')
  expect(await seeCases(other.call)).toEqual(NOT_FOUND)
  expect((await admin(world, 'Padma')).id).not.toBe(other.id)
})
