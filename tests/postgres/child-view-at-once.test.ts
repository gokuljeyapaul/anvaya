import { afterEach, beforeEach, expect, it } from 'vitest'
import { createChild, leaveView, openView } from '../support/children'
import { seeCircles } from '../support/home'
import { newPerson, PASSWORD, startAlone } from '../support/circles'
import { must } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

const database = realDatabase()
const ROUNDS = 40
let outside: Outside

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

it('of opening a child’s view and signing in again on that phone, only one ever works', async () => {
  const { call } = await newPerson(outside.startServer(), 'Meera')
  const child = must(await createChild(call, must(await startAlone(call, 'Raman family'))))
  const signIn = () => call('signIn', { email: 'meera@example.com', password: PASSWORD })
  for (let round = 0; round < ROUNDS; round += 1) {
    const works = [() => openView(call, child.id), signIn]
    const [first, second] = await Promise.all((round % 2 ? works : works.toReversed()).map((work) => work()))
    expect([first?.ok, second?.ok].toSorted()).toEqual([false, true])
    const isInView = !(await seeCircles(call)).ok
    expect(isInView).toBe((round % 2 ? first : second)?.ok)
    if (isInView) must(await leaveView(call, { password: PASSWORD }))
  }
}, 60_000)
