import { beforeEach, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  badPicture,
  decide,
  dispute,
  openAgain,
  postOf,
  report,
  safeFamily,
  shutDown,
  startAdmin,
  takeOrder,
  WAR,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { strangersTo } from '../support/strangers'
import type { Strangers } from '../support/strangers'
import { changePost, deletePost, writes } from '../support/timelines'

/** SPEC 22 and "Copies": an order is lifted by nothing but the answer about that order, here and wherever a copy is. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })
const WELL = 'flowers by the well'
const [CLOSED, OPEN] = [
  { here: false, copy: false },
  { here: true, copy: true },
]

let family: SafeFamily
let strangers: Strangers
let admin: Someone
let id: string
let copy: string
beforeEach(async () => {
  family = await safeFamily({ safetyPersonDailyPaise: 1e6, safetyDailyLimitPaise: 1e7 })
  strangers = await strangersTo(family)
  admin = await newPerson(family.world, 'Kavya')
  family.world.change({ admins: [admin.id] })
  must(await startAdmin(admin.call))
  const { world, arjun, meera, circle } = family
  const picture = await sends(world, arjun.call, badPicture(WELL), { contentType: 'image/jpeg' })
  id = await writes(arjun.call, 'One', [circle], { mediaIds: [picture] })
  copy = await strangers.share(WELL)
  await settles()
  // Only whoever reported it before can still say more once it is closed.
  must(await report(meera.call, postOf(id), 'threats'))
  await settles()
  must(await takeOrder(admin.call, postOf(id)))
  await settles()
})
const settles = async () => {
  for (let once = 0; once < 3; once += 1) {
    await family.world.settle()
    await family.world.tick()
  }
  await family.world.settle()
}
const isOpen = async (thing: string) =>
  (await family.world.db.query(`select 1 from safety_check where thing_id = $1 and status = 'fine'`, [thing])).rows
    .length > 0
const now = async () => ({ here: await isOpen(id), copy: await isOpen(copy) })
const caseOf = async (thing: string, why: string) => {
  const { rows } = await family.world.db.query<{ id: string }>(
    'select id from admin_case where thing_id = $1 and why = $2 order by opened_at desc limit 1',
    [thing, why],
  )
  if (!rows[0]) throw new Error(`No case: ${why}`)
  return rows[0].id
}
const answers = async (thing: string, why: string, says: 'open' | 'closed') => {
  must(await decide(admin.call, await caseOf(thing, why), says))
  await settles()
}
const saysOfAChild = async () => {
  must(await report(family.meera.call, postOf(id), 'child_sexual'))
  await settles()
}

it('the answer about the order opens it, and every copy', async () => {
  expect(await now()).toEqual(CLOSED)
  await answers(id, 'order', 'open')
  expect(await now()).toEqual(OPEN)
})

it('a yes about a child answers only that, also when both are about the same words', async () => {
  await saysOfAChild()
  await answers(id, 'child', 'open')
  expect(await now()).toEqual(CLOSED)
  await answers(id, 'order', 'open')
  expect(await now()).toEqual(OPEN)
})

it('and a yes about newer words neither, but both answers together open it', async () => {
  must(await changePost(family.arjun.call, id, { text: 'Two' }))
  await saysOfAChild()
  await answers(id, 'child', 'open')
  expect(await now()).toEqual(CLOSED)
  await answers(id, 'order', 'open')
  expect(await now()).toEqual(OPEN)
})

it('the answer about the order opens nothing that waits because of a child', async () => {
  must(await changePost(family.arjun.call, id, { text: 'Two' }))
  await saysOfAChild()
  await answers(id, 'order', 'open')
  expect(await isOpen(id)).toBe(false)
  await answers(id, 'child', 'closed')
  expect(await now()).toEqual(CLOSED)
})

it('no yes to whoever shared a copy opens that, nor the first one', async () => {
  must(await dispute(strangers.lakshmi.call, postOf(copy)))
  await settles()
  await answers(copy, 'disputed', 'open')
  expect(await now()).toEqual(CLOSED)
})

it('other words, a report taken back and an answer about those open nothing', async () => {
  for (const text of [WAR, 'Two', 'One']) {
    must(await changePost(family.arjun.call, id, { text }))
    await settles()
    await dispute(family.arjun.call, postOf(id))
    await settles()
    expect(await now()).toEqual(CLOSED)
  }
})

it.each(['account', 'circle'] as const)('nor does opening the %s again', async (of) => {
  const caseId = await caseOf(id, 'order')
  must(await shutDown(admin.call, caseId, of, 'now'))
  await settles()
  must(await openAgain(admin.call, caseId, of))
  await settles()
  expect(await now()).toEqual(CLOSED)
})

it('a copy stays closed once the first one is deleted, until the order is answered', async () => {
  await saysOfAChild()
  must(await deletePost(family.arjun.call, id))
  await settles()
  await answers(id, 'child', 'open')
  expect(await isOpen(copy)).toBe(false)
  await answers(id, 'order', 'open')
  expect(await isOpen(copy)).toBe(true)
})
