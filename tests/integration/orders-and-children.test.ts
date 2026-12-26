import type { SafetyThing } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  badPicture,
  decide,
  dispute,
  postOf,
  report,
  seeCase,
  safeFamily,
  startAdmin,
  takeOrder,
  WAR,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { strangersTo } from '../support/strangers'
import { changePost, writes } from '../support/timelines'

/** SPEC 22.13: an order and what was said about a child hold side by side, and each answer is about its own. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: SafeFamily
let admin: Someone
beforeEach(async () => {
  family = await safeFamily({ safetyPersonDailyPaise: 1e6, safetyDailyLimitPaise: 1e7 })
  admin = await newPerson(family.world, 'Kavya')
  family.world.change({ admins: [admin.id] })
  must(await startAdmin(admin.call))
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const settles = async () => {
  for (let once = 0; once < 3; once += 1) {
    await family.world.settle()
    await family.world.tick()
  }
  await family.world.settle()
}
const isOpen = async (id: string) =>
  (await family.world.db.query(`select 1 from safety_check where thing_id = $1 and status = 'fine'`, [id])).rows
    .length > 0
/** Reads the list first, as every admin does. */
const answers = async (id: string, why: string, says: 'open' | 'closed') => {
  const { rows } = await family.world.db.query<{ id: string }>(
    'select id from admin_case where thing_id = $1 and why = $2 order by opened_at desc limit 1',
    [id, why],
  )
  if (!rows[0]) throw new Error(`No case: ${why}`)
  must(await seeCase(admin.call, rows[0].id))
  must(await decide(admin.call, rows[0].id, says))
  await settles()
}
const changes = async (id: string, text: string) => {
  must(await changePost(family.arjun.call, id, { text }))
  await settles()
}
const says = async (id: string, who: Someone, as: 'threats' | 'child_sexual') => {
  must(await report(who.call, postOf(id), as))
  await settles()
}
/** Both saw it and said something, so that they can still say more once it is closed. */
const known = async (seen?: string) => {
  const { world, arjun, meera, circle } = family
  const picture = async (what: string) => sends(world, arjun.call, badPicture(what), { contentType: 'image/jpeg' })
  const id = await writes(arjun.call, 'One', [circle], { mediaIds: seen ? [await picture(seen)] : [] })
  await settles()
  await says(id, meera, 'threats')
  return id
}
const orders = async (what: SafetyThing) => {
  must(await takeOrder(admin.call, what))
  await settles()
}

describe('what somebody said about a child, and an admin agreed', () => {
  it('stays closed whatever its author writes, without an order', async () => {
    const id = await known()
    await says(id, family.meera, 'child_sexual')
    await answers(id, 'child', 'closed')
    await changes(id, 'Three')
    expect(await isOpen(id)).toBe(false)
  })

  it('and also once an order about older words is lifted', async () => {
    const id = await known()
    await orders(postOf(id))
    await changes(id, 'Two')
    await says(id, family.meera, 'child_sexual')
    await answers(id, 'child', 'closed')
    await changes(id, 'Three')
    expect(await isOpen(id)).toBe(false)
    await answers(id, 'order', 'open')
    expect(await isOpen(id)).toBe(false)
  })
})

it('an order that is lifted first leaves the child case, and a yes to that opens it', async () => {
  const id = await known()
  await orders(postOf(id))
  await changes(id, 'Two')
  await says(id, family.meera, 'child_sexual')
  await answers(id, 'order', 'open')
  expect(await isOpen(id)).toBe(false)
  await answers(id, 'child', 'open')
  expect(await isOpen(id)).toBe(true)
})

it.each(['waits', 'was a yes', 'was a no'] as const)('an order holds where a child case %s', async (before) => {
  const id = await known('flowers')
  const copy = await (await strangersTo(family)).share('flowers')
  await settles()
  await says(id, family.meera, 'child_sexual')
  if (before !== 'waits') await answers(id, 'child', before === 'was a yes' ? 'open' : 'closed')
  await orders(postOf(id))
  const now = async () => [await isOpen(id), await isOpen(copy)]
  expect(await now()).toEqual([false, false])
  if (before !== 'was a yes') await answers(id, 'child', 'open')
  expect(await now()).toEqual([false, false])
  await answers(id, 'order', 'open')
  expect(await now()).toEqual([true, true])
})

it('an order that came twice holds through a dispute, until one answer', async () => {
  const id = await known('flowers')
  const copy = await (await strangersTo(family)).share('flowers')
  await orders(postOf(id))
  await changes(id, 'Two')
  await orders(postOf(id))
  const now = async () => [await isOpen(id), await isOpen(copy)]
  await changes(id, WAR)
  await dispute(family.arjun.call, postOf(id))
  await changes(id, 'Two')
  expect(await now()).toEqual([false, false])
  await answers(id, 'order', 'open')
  expect(await now()).toEqual([true, true])
})

it('a name that an order is about comes back only after the answer to that', async () => {
  const { world, arjun, meera, appa } = family
  const what = { kind: 'person', id: arjun.id } as SafetyThing
  const nameNow = async () =>
    (await world.db.query<{ name: string }>('select name from person where id = $1', [arjun.id])).rows[0]?.name
  for (const { call } of [meera, appa]) must(await report(call, what, 'child_sexual'))
  await settles()
  await orders(what)
  expect(await nameNow()).toBe('?')
  must(await updateProfile(arjun.call, { name: 'Arjun R', language: 'en-IN', city: null, timeZone: null }))
  await settles()
  expect(await nameNow()).toBe('?')
  await answers(arjun.id, 'child', 'open')
  expect(await nameNow()).toBe('?')
  await answers(arjun.id, 'order', 'open')
  expect(await nameNow()).toBe('Arjun R')
})
