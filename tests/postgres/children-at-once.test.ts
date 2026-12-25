import { afterEach, beforeEach, expect, it } from 'vitest'
import { createChild } from '../support/children'
import { leaveCircle, newPerson, removeMember, setRole, startAlone } from '../support/circles'
import { must } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
const ROUNDS = 8
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

it('a child is never left with an adult who has just stopped being a core member', async () => {
  const server = outside.startServer()
  const [arjun, meera] = [await newPerson(server, 'Arjun'), await newPerson(server, 'Meera')]
  for (let round = 0; round < ROUNDS; round += 1) {
    const circle = must(await startAlone(arjun.call, `Family ${String(round)}`))
    const add = `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'core')`
    await database().pool.query(add, [circle.id, meera.id])
    const ways = [
      () => setRole(arjun.call, circle, meera.id, 'member'),
      () => removeMember(arjun.call, circle, meera.id),
      () => leaveCircle(meera.call, circle),
    ]
    const goes = ways[round % ways.length] ?? ways[0]
    await Promise.all([createChild(meera.call, circle), createChild(meera.call, circle), goes?.()])
    const { rows } = await database().pool.query('select 1 from child where circle_id = $1', [circle.id])
    expect(rows).toEqual([])
  }
}, 30_000)
