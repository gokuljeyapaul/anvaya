import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { newPerson, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { circlesOf, pinCircles } from '../support/circles-at-home'
import { accepts } from '../support/invitations'
import { must } from '../support/people'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
let outside: Outside
let server: Server
let meera: Someone
let mine: Circle[]

beforeEach(async () => {
  await database().pool.query('truncate person, circle cascade')
  outside = createOutside(database())
  server = outside.startServer({ circlesPerPersonMax: 3, sendsEmail: false })
  meera = await newPerson(server, 'Meera')
  mine = [must(await startAlone(meera.call, 'One')), must(await startAlone(meera.call, 'Two'))]
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})

/** Holds Meera until each of them waits, and then lets go. */
async function together(changes: (() => Promise<Result<unknown>>)[]): Promise<Result<unknown>[]> {
  const { pool, heldUp } = database()
  const under: Promise<Result<unknown>>[] = []
  await transaction(pool, async (tx) => {
    await tx.query('select 1 from person where id = $1 for update', [meera.id])
    await tx.query('select 1 from circle_member where person_id = $1 for update', [meera.id])
    for (const change of changes) {
      under.push(change())
      await heldUp(under.length)
    }
  }).finally(() => Promise.allSettled(under))
  return Promise.all(under)
}

async function invitedBy(name: string): Promise<string> {
  const { call } = await newPerson(server, name)
  const { id } = must(await startAlone(call, `${name}’s`))
  const who = { kind: 'new', name: 'Meera', callName: 'Meera', language: 'en-IN' } as const
  const { linkUrl } = must(await call('invite', { circleId: id, who }))
  return /#([\w-]+)/.exec(linkUrl ?? '')?.[1] ?? ''
}

it('starting and joining at the same moment never gives anybody more than the most', async () => {
  const [first, second] = [await invitedBy('Arjun'), await invitedBy('Ravi')]
  const results = await together([
    () => accepts(meera.call, first),
    () => startAlone(meera.call, 'Three'),
    () => accepts(meera.call, second),
    () => startAlone(meera.call, 'Four'),
  ])
  const refusals = results.flatMap((result) => (result.ok ? [] : [result.error]))
  expect(refusals).toEqual(['too_many_circles', 'too_many_circles', 'too_many_circles'])
  expect(await circlesOf(meera.call)).toHaveLength(3)
})

it('two phones pinning at the same moment: one of the two orders, and never a mix', async () => {
  const [one, two] = mine.map(({ id }) => id)
  const orders = [[one, two], [two, one], [two]]
  const results = await together(orders.map((order) => () => pinCircles(meera.call, order)))
  expect(results.every(({ ok }) => ok)).toBe(true)
  const pinned = (await circlesOf(meera.call)).filter((circle) => circle.pinned !== null)
  const order = pinned.toSorted((a, b) => (a.pinned ?? 0) - (b.pinned ?? 0)).map(({ id }) => id)
  expect(orders).toContainEqual(order)
})
