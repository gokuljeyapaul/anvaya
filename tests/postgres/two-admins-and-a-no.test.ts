import { afterEach, beforeEach, expect, it } from 'vitest'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import { must } from '../support/people'
import { decide, dispute, postOf, report, seeCase, startAdmin } from '../support/safety'
import { changePost, writes } from '../support/timelines'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

/** SPEC 22.13: a no and an older yes said once more, or a new case, by two at the same moment: it never opens. */
const database = realDatabase()
const ROUNDS = 12
let outside: Outside
beforeEach(() => {
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

const family = async () => {
  const server = outside.startServer()
  const arjun = await newPerson(server, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const [meera, appa] = [await newPerson(server, 'Meera'), await newPerson(server, 'Raman')]
  for (const { id } of [meera, appa])
    await database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      id,
    ])
  const admins = [await newPerson(server, 'Lakshmi'), await newPerson(server, 'Kavya')]
  const place = outside.startServer({ admins: admins.map(({ id }) => id) })
  const calls = []
  for (const email of ['lakshmi@example.com', 'kavya@example.com']) {
    const call = place.browser()
    must(await call('signIn', { email, password: PASSWORD }))
    must(await startAdmin(call))
    calls.push(call)
  }
  const [first, second] = calls
  if (!first || !second) throw new Error('Two admins are needed')
  return { arjun, circle, meera, appa, first, second }
}

it('a no to one case holds, whoever answers another at the same moment', async () => {
  const { arjun, circle, meera, appa, first, second } = await family()
  const ends: unknown[] = []
  for (let round = 0; round < ROUNDS; round += 1) {
    await database().pool.query('truncate guess')
    const post = await writes(arjun.call, `One ${String(round)}`, [circle])
    await outside.settle()
    const caseNow = async () => {
      await outside.settle()
      const { rows } = await database().pool.query<{ id: string }>(
        'select id from admin_case where thing_id = $1 order by opened_at desc limit 1',
        [post],
      )
      return rows[0]?.id ?? ''
    }
    must(await report(meera.call, postOf(post), 'child_sexual'))
    const one = await caseNow()
    must(await decide(first, one, 'open'))
    await outside.settle()
    must(await changePost(arjun.call, post, { text: `Two ${String(round)}` }))
    await outside.settle()
    must(await report(appa.call, postOf(post), 'child_sexual'))
    const two = await caseNow()
    expect(two).not.toBe(one)
    if (round % 2 === 0) must(await decide(first, two, 'open'))
    await outside.settle()
    must(await seeCase(first, one))
    must(await seeCase(second, two))
    const both = [() => decide(first, one, 'closed'), () => decide(second, two, 'open')]
    const answers = await Promise.all((round % 4 < 2 ? both : both.toReversed()).map((says) => says()))
    await outside.settle()
    const { rows } = await database().pool.query<{ status: string }>(
      'select status from safety_check where thing_id = $1',
      [post],
    )
    ends.push({ ok: answers.map(({ ok }) => ok), status: rows[0]?.status })
  }
  expect(ends).toEqual(ends.map(() => ({ ok: [true, true], status: 'for_admin' })))
}, 300_000)

it('its author disputes what it says today at the moment of a no, and it never opens', async () => {
  const { arjun, circle, meera, first } = await family()
  const ends: unknown[] = []
  for (let round = 0; round < ROUNDS; round += 1) {
    await database().pool.query('truncate guess')
    const post = await writes(arjun.call, `One ${String(round)}`, [circle])
    await outside.settle()
    must(await report(meera.call, postOf(post), 'child_sexual'))
    must(await changePost(arjun.call, post, { text: `Two ${String(round)}` }))
    await outside.settle()
    const cases = async () => {
      const { rows } = await database().pool.query<{ id: string; why: string; decision: string }>(
        'select id, why, decision from admin_case where thing_id = $1 order by opened_at desc',
        [post],
      )
      return rows
    }
    const [one] = await cases()
    must(await seeCase(first, one?.id ?? ''))
    const both = [() => decide(first, one?.id ?? '', 'closed'), () => dispute(arjun.call, postOf(post))]
    const answers = await Promise.all((round % 2 === 0 ? both : both.toReversed()).map((says) => says()))
    await outside.settle()
    // Whoever disputed first has made the admin look again. Then nobody has said no yet, and the case waits.
    const [no, disputed] = round % 2 === 0 ? answers : answers.toReversed()
    expect(disputed?.ok).toBe(true)
    if (!no?.ok) expect(no).toMatchObject({ error: 'look_again' })
    const waits = (await cases()).filter(({ why, decision }) => why === 'child' && decision === 'waiting')
    const { rows } = await database().pool.query<{ status: string }>(
      'select status from safety_check where thing_id = $1',
      [post],
    )
    ends.push({ waits: waits.length, isOpen: rows[0]?.status === 'fine' })
  }
  expect(ends).toEqual(ends.map(() => ({ waits: 1, isOpen: false })))
}, 300_000)
