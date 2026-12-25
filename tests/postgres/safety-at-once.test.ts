import { afterEach, beforeEach, expect, it } from 'vitest'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import { must } from '../support/people'
import { DOUBTFUL, report } from '../support/safety'
import { seePost, seesIn, writes } from '../support/timelines'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

/** Arjun, Meera and Raman in one circle, on whichever server a test wants. */
async function threeRelatives({ browser }: Server) {
  const at = { browser: () => browser() }
  const arjun = await newPerson(at, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const others = [await newPerson(at, 'Meera'), await newPerson(at, 'Raman')] as const
  for (const { id } of others) {
    await database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      id,
    ])
  }
  const [meera, appa] = others
  return { arjun, meera, appa, circle }
}

it('the same words shared many times at once are paid for once', async () => {
  const servers = [1, 2].map(() => outside.startServer())
  const [first, second] = servers as [Server, Server]
  const { arjun, circle } = await threeRelatives(first)
  const phone = second.browser()
  must(await phone('signIn', { email: 'arjun@example.com', password: PASSWORD }))
  await Promise.all([1, 2, 3, 4, 5, 6].map((one) => writes(one % 2 ? arjun.call : phone, 'Good morning', [circle])))
  await outside.settle()
  expect(outside.safety.asked.filter(({ content }) => content === 'Good morning')).toHaveLength(1)
})

it('many things at once never cost more than the day allows', async () => {
  const limit = 5
  const first = outside.startServer()
  const { arjun, meera, circle } = await threeRelatives(first)
  await outside.settle()
  await database().pool.query('truncate spending')
  outside.safety.asked = []
  const second = outside.startServer({ safetyDailyLimitPaise: limit, safetyWaitMs: 20 })
  const phone = second.browser()
  must(await phone('signIn', { email: 'arjun@example.com', password: PASSWORD }))
  await Promise.all(Array.from({ length: 12 }, (_, i) => writes(phone, `Morning ${String(i)}`, [circle])))
  await outside.settle()
  expect(outside.safety.asked.length).toBeLessThanOrEqual(limit)
  expect((await seesIn(meera.call, circle)).length).toBe(outside.safety.asked.length)
  expect(await seesIn(arjun.call, circle)).toHaveLength(12)
})

it('words that change while they are being checked are never let through by the old answer', async () => {
  const server = outside.startServer({ safetyWaitMs: 20 })
  const { arjun, meera, circle } = await threeRelatives(server)
  let letGo: (() => void) | undefined
  const held = new Promise<void>((resolve) => (letGo = resolve))
  outside.safety.before = () => held
  const id = await writes(arjun.call, 'The wedding', [circle])
  outside.safety.before = () => Promise.resolve()
  must(await arjun.call('changePost', { postId: id, text: `The wedding ${DOUBTFUL}` }))
  letGo?.()
  await outside.settle()
  expect(await seePost(meera.call, id)).toMatchObject({ ok: false, error: 'not_found' })
})

it('two reports at the same moment count as two', async () => {
  const server = outside.startServer()
  const { arjun, meera, appa, circle } = await threeRelatives(server)
  const id = await writes(arjun.call, 'She is a thief [[judge:hold]]', [circle])
  await outside.settle()
  await Promise.all([meera, appa].map(({ call }) => report(call, { kind: 'post', id })))
  await outside.settle()
  expect(must(await seePost(arjun.call, id))).toMatchObject({ check: { status: 'held' } })
})
