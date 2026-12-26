import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { CHILD, decide, dispute, postOf, safeFamily, seeCase, startAdmin, takeOrder, WAR } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, writes } from '../support/timelines'

/** SPEC 22.13: an admin can change a yes into a no. That no is their last answer about a child, however old its case is. */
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
const changes = async (id: string, text: string) => {
  must(await changePost(family.arjun.call, id, { text }))
  await settles()
}
const lastCase = async (id: string) => {
  const { rows } = await family.world.db.query<{ id: string }>(
    'select id from admin_case where thing_id = $1 order by opened_at desc, id desc limit 1',
    [id],
  )
  if (!rows[0]) throw new Error('No case')
  return rows[0].id
}
/** Reads it first, as every admin does. */
const answers = async (caseId: string, says: 'open' | 'closed') => {
  must(await seeCase(admin.call, caseId))
  must(await decide(admin.call, caseId, says))
  await settles()
}
const oneYes = async () => {
  const id = await writes(family.arjun.call, ONE, [family.circle])
  await settles()
  const first = await lastCase(id)
  await answers(first, 'open')
  return { id, first }
}
/** Two child cases, and a yes to each. */
const twoYeses = async () => {
  const { id, first } = await oneYes()
  await changes(id, TWO)
  const second = await lastCase(id)
  expect(second).not.toBe(first)
  await answers(second, 'open')
  expect(await isOpen(id)).toBe(true)
  return { id, first, second }
}

it.each(['one case', 'two cases'] as const)('lifting an order opens nothing after such a no, with %s', async (many) => {
  const { id, first } = many === 'two cases' ? await twoYeses() : await oneYes()
  await changes(id, 'Mangoes')
  const order = must(await takeOrder(admin.call, postOf(id)))
  await settles()
  await answers(first, 'closed')
  await answers(order.id, 'open')
  expect(await isOpen(id)).toBe(false)
})

it('and the yes to the newer case, said once more, is no yes to that one', async () => {
  const { id, first, second } = await twoYeses()
  await changes(id, ONE)
  await answers(first, 'closed')
  await changes(id, 'Mangoes')
  await answers(second, 'open')
  expect(await isOpen(id)).toBe(false)
})

it.each(['one case', 'two cases'] as const)(
  'a yes that becomes a no closes the words of today, with %s',
  async (many) => {
    const { id, first } = many === 'two cases' ? await twoYeses() : await oneYes()
    await changes(id, 'Mangoes')
    expect(await isOpen(id)).toBe(true)
    await answers(first, 'closed')
    expect(await isOpen(id)).toBe(false)
  },
)

it('a no to a case that is also ordered holds once the order is lifted', async () => {
  const id = await writes(family.arjun.call, ONE, [family.circle])
  await settles()
  const first = await lastCase(id)
  must(await takeOrder(admin.call, postOf(id)))
  await settles()
  await answers(first, 'closed')
  await changes(id, 'Mangoes')
  await answers(first, 'open')
  expect(await isOpen(id)).toBe(false)
  await answers(first, 'open')
  expect(await isOpen(id)).toBe(true)
})

it('a no to what was asked about again holds, and so does one while its words are being looked at', async () => {
  const id = await writes(family.arjun.call, ONE, [family.circle])
  await settles()
  const first = await lastCase(id)
  await answers(first, 'closed')
  await changes(id, 'Mangoes')
  must(await dispute(family.arjun.call, postOf(id)))
  must(await seeCase(admin.call, first))
  must(await changePost(family.arjun.call, id, { text: WAR }))
  must(await decide(admin.call, first, 'closed'))
  await settles()
  expect(await isOpen(id)).toBe(false)
  await changes(id, 'Rain')
  expect(await isOpen(id)).toBe(false)
})

it('of two answers at the same moment the thing is as the case says', async () => {
  const id = await writes(family.arjun.call, ONE, [family.circle])
  await settles()
  const first = await lastCase(id)
  must(await seeCase(admin.call, first))
  await Promise.all([decide(admin.call, first, 'closed'), decide(admin.call, first, 'open')])
  await settles()
  const { rows } = await family.world.db.query<{ stands: string }>('select stands from admin_case where id = $1', [
    first,
  ])
  expect(await isOpen(id)).toBe(rows[0]?.stands === 'open')
})
