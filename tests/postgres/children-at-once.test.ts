import { afterEach, beforeEach, expect, it } from 'vitest'
import { CHILDREN_MAX, createChild } from '../support/children'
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

it('the last of an adult’s twelve profiles goes to one child, also in two circles', async () => {
  const { call, id } = await newPerson(outside.startServer(), 'Meera')
  const circles = [must(await startAlone(call, 'Raman family')), must(await startAlone(call, 'Cousins'))]
  for (let round = 0; round < ROUNDS; round += 1) {
    const [home, other] = circles
    if (!home || !other) throw new Error('There are two circles')
    await database().pool.query('delete from child')
    for (let n = 1; n < CHILDREN_MAX; n += 1) must(await createChild(call, home))
    const made = await Promise.all([home, other, home, other].map((circle) => createChild(call, circle)))
    expect(made.filter(({ ok }) => ok)).toHaveLength(1)
    for (const one of made) if (!one.ok) expect(one.error).toBe('children_full')
    const { rows } = await database().pool.query('select 1 from guardian where person_id = $1', [id])
    expect(rows).toHaveLength(CHILDREN_MAX)
  }
}, 30_000)
