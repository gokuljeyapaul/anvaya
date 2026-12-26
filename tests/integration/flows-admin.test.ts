import { afterEach, beforeEach, expect, it } from 'vitest'
import { createAdmin } from '../../web/src/flows/admin'
import { createDispute } from '../../web/src/flows/dispute'
import { newPerson, PASSWORD } from '../support/circles'
import type { Someone } from '../support/circles'
import { NO_PASSKEYS } from '../support/flows'
import { heldPost, postOf, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'

/** The page has to tell an admin from everybody else by what the real backend answers. */
let family: SafeFamily
let lakshmi: Someone
beforeEach(async () => {
  family = await safeFamily()
  lakshmi = await newPerson(family.world, 'Lakshmi')
  family.world.change({ admins: [lakshmi.id] })
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})

it('gives the door only to an admin, and asking for it uses up no try', async () => {
  for (const call of [family.world.browser(), family.appa.call]) {
    const flow = createAdmin(call, NO_PASSKEYS)
    await flow.open()
    expect(flow.now()).toEqual({ show: 'nothing_here' })
  }
  const flow = createAdmin(lakshmi.call, NO_PASSKEYS)
  for (let n = 0; n < 30; n += 1) await flow.open()
  expect(flow.now()).toMatchObject({ show: 'door', provesBy: 'password', isOver: false })
  await flow.enter(PASSWORD)
  expect(flow.now()).toMatchObject({ show: 'cases', cases: [] })
  flow.close()
})

it('leads from a dispute to a decision', async () => {
  const id = await heldPost(family)
  await createDispute(family.arjun.call, postOf(id)).ask()
  const flow = createAdmin(lakshmi.call, NO_PASSKEYS)
  await flow.open()
  await flow.enter(PASSWORD)
  const now = flow.now()
  if (now.show !== 'cases') throw new Error('Expected the list')
  await flow.choose(now.cases[0]?.id ?? ('' as never))
  await flow.look()
  expect(flow.now()).toMatchObject({ show: 'case', one: { why: 'disputed' }, evidence: { files: [] } })
  await flow.decide('open')
  expect(flow.now()).toMatchObject({ show: 'cases', cases: [], did: 'open' })
  await flow.leave()
  await flow.open()
  expect(flow.now()).toMatchObject({ show: 'door', isOver: false })
  flow.close()
})

it('closes an account and opens it again, by an order, and both are in the records', async () => {
  const id = await heldPost(family, 'The jackfruit war')
  const flow = createAdmin(lakshmi.call, NO_PASSKEYS)
  await flow.open()
  await flow.enter(PASSWORD)
  flow.beginOrder()
  await flow.takeOrder(postOf(id))
  expect(flow.now()).toMatchObject({ show: 'case', one: { why: 'order', closures: [] }, did: 'took_order' })
  await flow.shut('account', 'now', 'the_law')
  expect(flow.now()).toMatchObject({ one: { closures: [{ of: 'account', state: 'for_now' }] }, did: 'shut' })
  expect(await family.arjun.call('seePosts', {})).toMatchObject({ ok: false })
  await flow.openAgain('account')
  expect(flow.now()).toMatchObject({ one: { closures: [] }, did: 'opened_again' })
  await flow.seeRecords()
  expect(flow.now()).toMatchObject({
    show: 'records',
    me: lakshmi.id,
    records: [
      { did: 'opened_again', of: 'account' },
      { did: 'shut', reason: 'the_law' },
      { did: 'took_order' },
      { did: 'came_in' },
    ],
  })
  expect(JSON.stringify(flow.now())).not.toMatch(/Arjun|jackfruit/)
  flow.close()
})
