import { afterEach, beforeEach, expect, it } from 'vitest'
import { newPerson, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import {
  decide,
  dispute,
  disputedPost,
  DOUBTFUL,
  NOT_FOUND,
  onlyCase,
  postOf,
  seeCase,
  shutDown,
} from '../support/safety'
import { openAgain, seeRecords, startAdmin } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, seePost } from '../support/timelines'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle, admin_case cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

/** One held post that waits for two admins, each on a server of their own. */
async function waiting() {
  const server = outside.startServer()
  const arjun = await newPerson(server, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const meera = await newPerson(server, 'Meera')
  await database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    circle.id,
    meera.id,
  ])
  const post = await disputedPost({ world: server, arjun, circle } as unknown as SafeFamily)
  const named = [await newPerson(server, 'Lakshmi'), await newPerson(server, 'Kamala')]
  const admins = named.map(({ id }) => id)
  const calls: Someone['call'][] = []
  for (const name of ['Lakshmi', 'Kamala']) {
    const call = outside.startServer({ admins }).browser()
    must(await call('signIn', { email: `${name.toLowerCase()}@example.com`, password: 'coffee-before-dawn' }))
    must(await startAdmin(call))
    calls.push(call)
  }
  const [first, second] = calls as [Someone['call'], Someone['call']]
  return { arjun, meera, circle, post, first, second, caseId: (await onlyCase(first)).id }
}

it('both asking at the same moment close it for good, and each is written down', async () => {
  const { first, second, caseId } = await waiting()
  for (const shut of await Promise.all([first, second].map((call) => shutDown(call, caseId, 'circle', 'good'))))
    must(shut)
  expect(must(await seeCase(first, caseId)).closures).toEqual([{ of: 'circle', state: 'for_good' }])
  expect(must(await seeRecords(first)).items.filter(({ did }) => did === 'shut')).toHaveLength(2)
})

it('deciding, closing and opening at once never stand in each other’s way', async () => {
  const { arjun, first, second, post, caseId } = await waiting()
  for (let round = 0; round < 6; round++) {
    const answers = await Promise.all([
      decide(first, caseId, round % 2 ? 'open' : 'closed'),
      shutDown(second, caseId, 'circle', 'now'),
      shutDown(first, caseId, 'account', 'now'),
      openAgain(second, caseId, 'account'),
      openAgain(first, caseId, 'circle'),
      dispute(arjun.call, postOf(post)),
    ])
    for (const answer of answers) if (!answer.ok) expect(['not_found', 'sign_in_required']).toContain(answer.error)
  }
})

it('an admin who lets it through never lets through what its author has just put in its place', async () => {
  const { arjun, meera, first, post, caseId } = await waiting()
  for (let round = 0; round < 5; round++) {
    const worse = `Worse ${String(round)} ${DOUBTFUL}`
    await Promise.all([decide(first, caseId, 'open'), changePost(arjun.call, post, { text: worse })])
    await outside.settle()
    expect(await seePost(meera.call, post)).toEqual(NOT_FOUND)
  }
})

it('disputing many times at once counts once', async () => {
  const { arjun, first, post, caseId } = await waiting()
  must(await decide(first, caseId, 'closed'))
  await Promise.all([1, 2, 3, 4].map(() => dispute(arjun.call, postOf(post))))
  must(await decide(first, caseId, 'closed'))
  const { rows } = await database().pool.query('select disputes from admin_case')
  expect(rows).toEqual([{ disputes: 2 }])
})

it('the login of the app can add to what admins did, and do nothing else to it', async () => {
  await waiting()
  const { pool, port } = database()
  const count = async () => (await pool.query('select 1 from admin_record')).rowCount
  const before = await count()
  expect(before).toBeGreaterThan(0)
  for (const change of [
    'delete from admin_record',
    "update admin_record set did = 'came_in'",
    'truncate admin_record',
  ]) {
    await expect(port.query(change), change).rejects.toThrow(/permission denied/)
  }
  // Nor can whoever owns the tables, without taking that away first.
  await expect(pool.query('delete from admin_record')).rejects.toThrow('can not be changed')
  expect(await count()).toBe(before)
})
