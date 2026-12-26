import { beforeEach, expect, it, vi } from 'vitest'
import { newPerson, send } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { casesOf, CHILD, decide, dispute, postOf, safeFamily, seeCase, startAdmin } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, seePost, unsharePost, writes } from '../support/timelines'

/** SPEC 22.13: what is asked after a no, and who can still get out of it. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })
const ONE = `One ${CHILD}`
const TWO = `Two ${CHILD}`
let family: SafeFamily
let admin: Someone
beforeEach(async () => {
  family = await safeFamily({ safetyPersonDailyPaise: 1e6, safetyDailyLimitPaise: 1e7 })
  admin = await newPerson(family.world, 'Kavya')
  family.world.change({ admins: [admin.id] })
  must(await startAdmin(admin.call))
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
const changes = async (id: string, text: string) => {
  must(await changePost(family.arjun.call, id, { text }))
  await settles()
}
const starts = async (text: string) => {
  const id = await writes(family.arjun.call, text, [family.circle])
  await settles()
  return id
}
const lastCase = async (id: string) => {
  const { rows } = await family.world.db.query<{ id: string }>(
    'select id from admin_case where thing_id = $1 order by opened_at desc, id desc limit 1',
    [id],
  )
  return rows[0]?.id ?? ''
}
const answers = async (caseId: string, says: 'open' | 'closed') => {
  must(await seeCase(admin.call, caseId))
  must(await decide(admin.call, caseId, says))
  await settles()
}
const waiting = async () => (await casesOf(admin.call)).map((each) => each.id)

it('its author can ask once more, also when they had changed it before the no, and a yes to that opens it', async () => {
  const id = await starts(ONE)
  const first = await lastCase(id)
  await changes(id, 'Mangoes')
  await answers(first, 'closed')
  expect(await isOpen(id)).toBe(false)
  must(await dispute(family.arjun.call, postOf(id)))
  await settles()
  const [asked] = await waiting()
  if (!asked) throw new Error('Nobody is asked')
  await answers(asked, 'open')
  expect(await isOpen(id)).toBe(true)
})

it('a dispute about words with an older yes asks anew, and going back to them opens nothing', async () => {
  const id = await starts(ONE)
  const first = await lastCase(id)
  await answers(first, 'open')
  await changes(id, TWO)
  const second = await lastCase(id)
  await answers(second, 'open')
  await answers(first, 'closed')
  expect(await isOpen(id)).toBe(false)
  await changes(id, ONE)
  await changes(id, TWO)
  expect(await isOpen(id)).toBe(false)
  must(await dispute(family.arjun.call, postOf(id)))
  await settles()
  expect(await isOpen(id)).toBe(false)
  expect(await waiting()).toEqual([second])
  await answers(second, 'closed')
  await answers(first, 'open')
  expect(await isOpen(id)).toBe(false)
  await answers(second, 'open')
  expect(await isOpen(id)).toBe(true)
})

it('going back to older words asks about those, and an old yes to the others then opens nothing', async () => {
  const id = await starts(ONE)
  const one = await lastCase(id)
  await changes(id, TWO)
  const two = await lastCase(id)
  expect(two).not.toBe(one)
  await changes(id, ONE)
  expect(await waiting()).toEqual([one])
  expect(await decide(admin.call, two, 'open')).toMatchObject({ error: 'look_again' })
  await answers(one, 'closed')
  await answers(two, 'open')
  expect(await isOpen(id)).toBe(false)
  await changes(id, 'Rain')
  expect(await isOpen(id)).toBe(false)
  await answers(one, 'open')
  expect(await isOpen(id)).toBe(true)
})

it('a newer case waits on, whatever is said once more about an older one', async () => {
  const id = await starts(ONE)
  const one = await lastCase(id)
  await answers(one, 'open')
  await changes(id, TWO)
  const two = await lastCase(id)
  for (const says of ['closed', 'open'] as const) {
    await answers(one, says)
    expect(await isOpen(id)).toBe(false)
    expect(await waiting()).toEqual([two])
  }
  await answers(two, 'open')
  expect(await isOpen(id)).toBe(true)
})

it('an admin sees what it says today, with what it said before beside it, and a no to that holds as well', async () => {
  const id = await starts(ONE)
  const first = await lastCase(id)
  await changes(id, 'Mangoes')
  await answers(first, 'closed')
  // Nobody looks any more, so what it says today is only what it says.
  await changes(id, 'More mangoes')
  must(await dispute(family.arjun.call, postOf(id)))
  await settles()
  const [asked = ''] = await waiting()
  expect(asked).not.toBe(first)
  const looked = await send<object>(admin.call, 'lookAtCase', { caseId: asked, mayShowAChild: true })
  expect(must(looked)).toMatchObject({ words: 'More mangoes', earlier: [{ words: ONE }] })
  await answers(asked, 'closed')
  expect(must(await seePost(family.arjun.call, id))).toMatchObject({ check: { status: 'held', answered: 'once' } })
  await answers(first, 'open')
  expect(await isOpen(id)).toBe(false)
  await answers(asked, 'open')
  expect(await isOpen(id)).toBe(true)
  // What was wrong before stays so.
  await answers(first, 'closed')
  expect(await isOpen(id)).toBe(false)
})

it('a yes to the older words alone opens nothing while a dispute about what it says today waits', async () => {
  const id = await starts(ONE)
  const one = await lastCase(id)
  await answers(one, 'open')
  await changes(id, TWO)
  const two = await lastCase(id)
  await answers(two, 'open')
  await answers(one, 'closed')
  must(await dispute(family.arjun.call, postOf(id)))
  await settles()
  await answers(one, 'open')
  expect(await isOpen(id)).toBe(false)
  expect(await waiting()).toEqual([two])
  await answers(two, 'open')
  expect(await isOpen(id)).toBe(true)
})

it('what waited before the no is asked anew by a dispute after it, and a yes opens it', async () => {
  const id = await starts(ONE)
  const one = await lastCase(id)
  await answers(one, 'open')
  await changes(id, TWO)
  const two = await lastCase(id)
  await answers(one, 'closed')
  must(await dispute(family.arjun.call, postOf(id)))
  await settles()
  expect(await waiting()).toEqual([two])
  await answers(two, 'open')
  expect(await isOpen(id)).toBe(true)
})

it('nobody is asked about what is in no circle any more', async () => {
  const id = await starts(ONE)
  await answers(await lastCase(id), 'closed')
  must(await unsharePost(family.arjun.call, id, family.circle))
  await settles()
  await dispute(family.arjun.call, postOf(id))
  await settles()
  expect(await waiting()).toEqual([])
})
