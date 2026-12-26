import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { newPerson, startAlone } from '../support/circles'
import { sendLetter } from '../support/letters'
import { createMemory } from '../support/memories'
import { must } from '../support/people'
import { createPost } from '../support/timelines'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside } from './support/servers'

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

it('of different things under one id at the same moment there is one, and the others hear so', async () => {
  const { call } = await newPerson(outside.startServer(), 'Arjun')
  const circle = must(await startAlone(call, 'Raman family'))
  for (let round = 1; round <= 5; round += 1) {
    const sendId = crypto.randomUUID()
    const circleIds = [circle.id]
    const sent: Result<unknown>[] = await Promise.all([
      createPost(call, { text: 'Mangoes', circleIds, sendId }),
      createPost(call, { text: 'Bananas', circleIds, sendId: sendId.toUpperCase() }),
      createPost(call, { text: 'Mangoes', circleIds: [], sendId }),
      createMemory(call, { title: 'Mangoes', circleIds, sendId }),
      sendLetter(call, circle, { to: 'everyone', text: 'Mangoes', ...{ sendId } }),
    ])
    expect(sent.filter(({ ok }) => ok)).toHaveLength(1)
    expect(sent.filter(({ ok }) => !ok)).toEqual(Array(4).fill({ ok: false, error: 'already_sent' }))
    const made = 'select id from post union all select id from memory union all select id from letter'
    expect((await database().pool.query(made)).rowCount).toBe(round)
  }
})
