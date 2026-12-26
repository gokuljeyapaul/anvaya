import { afterEach, beforeEach, expect, it } from 'vitest'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { decide, NOT_FOUND, onlyCase, postOf, report, seeCase, startAdmin } from '../support/safety'
import { seePost, writes } from '../support/timelines'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

/** SPEC 22.8 while both happen at the same moment. */
const database = realDatabase()
const NAMES = ['Meera', 'Raman', 'Kavya', 'Ravi', 'Leela', 'Joseph']
type Six = [Someone, Someone, Someone, Someone, Someone, Someone]
let outside: Outside

beforeEach(async () => {
  await database().pool.query(
    'truncate person, circle, admin_case, child_case, closed_file, media, event, guess cascade',
  )
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

async function scene() {
  const server = outside.startServer()
  const arjun = await newPerson(server, 'Arjun')
  const circle = must(await startAlone(arjun.call, 'Raman family'))
  const relatives: Someone[] = []
  for (const name of NAMES) {
    const someone = await newPerson(server, name)
    await database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      someone.id,
    ])
    relatives.push(someone)
  }
  const named = [await newPerson(server, 'Lakshmi'), await newPerson(server, 'Kamala')]
  const admins = named.map(({ id }) => id)
  const calls: Someone['call'][] = []
  for (const name of ['lakshmi', 'kamala']) {
    const call = outside.startServer({ admins }).browser()
    must(await call('signIn', { email: `${name}@example.com`, password: PASSWORD }))
    must(await startAdmin(call))
    calls.push(call)
  }
  const [first, second] = calls as [Someone['call'], Someone['call']]
  const post = await writes(arjun.call, 'Bath day', [circle])
  await outside.settle()
  return { arjun, relatives, first, second, post }
}

it(
  'whoever says it while an admin opens is always heard: it ends closed, and waits',
  { timeout: 120_000 },
  async () => {
    const { relatives, first, second, post } = await scene()
    const [meera, one, two, three, four, witness] = relatives as Six
    const others = [one, two, three, four]
    must(await report(meera.call, postOf(post), 'child_sexual'))
    await outside.settle()
    const { id } = await onlyCase(first)
    must(await decide(first, id, 'open'))
    for (const who of others) {
      await outside.settle()
      must(await seePost(witness.call, post))
      // Both admins say once more what they said before, on two servers, while somebody new says so.
      must(await seeCase(first, id))
      must(await seeCase(second, id))
      const [said] = await Promise.all([
        report(who.call, postOf(post), 'child_sexual'),
        decide(first, id, 'open'),
        decide(second, id, 'open'),
      ])
      must(said)
      await outside.settle()
      expect(await seePost(witness.call, post)).toEqual(NOT_FOUND)
      expect(must(await seeCase(first, id)).decision).toBe('waiting')
      must(await decide(first, id, 'open'))
    }
  },
)

it('two who say it at once close it once, and an admin opens it for both', { timeout: 120_000 }, async () => {
  const { relatives, first, post } = await scene()
  const [meera, appa, , , , witness] = relatives as Six
  must(await seePost(witness.call, post))
  await Promise.all([meera, appa].map((who) => report(who.call, postOf(post), 'child_sexual')))
  await outside.settle()
  expect(await seePost(witness.call, post)).toEqual(NOT_FOUND)
  must(await decide(first, (await onlyCase(first)).id, 'open'))
  await outside.settle()
  must(await seePost(witness.call, post))
})
