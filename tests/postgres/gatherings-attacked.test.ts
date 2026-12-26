import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import type { PersonId } from '@anvaya/shared'
import type { Result } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { addSide, asks, handOver, leaveGathering, refusalOf, seeGathering, SIDES_MAX } from '../support/gatherings'
import { must } from '../support/people'
import { TALES } from '../support/readings'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { endsAlone, stoppable } from './support/stopping'
import { aFamily } from './support/writes'
import type { Family, People } from './support/writes'

const database = realDatabase()
let outside: Outside
let server: Server
let port: ReturnType<typeof stoppable>
let people: People

beforeAll(async () => {
  port = stoppable(database().port)
  outside = createOutside({ port })
  server = outside.startServer({ tales: TALES, newAccountsDailyMax: 10_000 })
  people = {
    arjun: await newPerson(server, 'Arjun'),
    ravi: await newPerson(server, 'Ravi'),
    meera: await newPerson(server, 'Meera'),
    diya: await newPerson(server, 'Diya'),
  }
  await outside.settle()
})
beforeEach(() => database().pool.query('truncate circle, post, memory, letter cascade'))
afterEach(async () => {
  await outside.settle()
  outside.problems.length = 0
})

type Change = () => Promise<Result<unknown>>

/** Holds one at each place where it has locked something, and lets the other run until it ends or waits. */
async function meet(make: () => Promise<[Change, Change]>): Promise<string[]> {
  const stuck: string[] = []
  for (let after = 1; after < 60; after += 1) {
    const [one, other] = await make()
    const { at, goOn, ends } = await port.stop(one, { after, onlyHolding: true })
    if (at === null) return stuck
    const second = other()
    await endsAlone(database(), second)
    goOn()
    const results = await Promise.all([ends, second])
    await outside.settle()
    const why = outside.problems.splice(0).map(String).join(', ')
    if (why !== '' || results.some((result) => refusalOf(result) === 'internal')) {
      stuck.push(`${why} after: ${at.replaceAll(/\s+/g, ' ').trim().slice(0, 70)}`)
    }
  }
  throw new Error('It never ends')
}

/** Ravi asked Appa further where Meera has a side, and then Lakshmi instead, who hasn’t joined either. */
async function handedOver(): Promise<Family & { firstId: string; lakshmi: { id: PersonId } }> {
  const { pool } = database()
  const family = await aFamily(pool, people)
  const { rows } = await pool.query<{ id: PersonId }>(
    `with elder as (insert into person (name, language) values ('Lakshmi', 'ta-IN') returning id)
     insert into circle_member (circle_id, person_id, role) select $1, id, 'member' from elder returning person_id as id`,
    [family.circle.id],
  )
  const lakshmi = { id: rows[0]?.id ?? ('' as PersonId) }
  const { ravi, circle, appaId, gatheringId } = family
  const further = { gatheringId, withoutJoining: true }
  const firstId = must(await asks(ravi.call, circle, { id: appaId }, 'And then?', further)).thread.id
  const next = must(await handOver(ravi.call, firstId, lakshmi, true)).thread.id
  await outside.settle()
  // Their ids are by chance, and the lock goes by them.
  return next < firstId ? { ...family, firstId, lakshmi } : handedOver()
}

const AROUND: Record<string, (family: Awaited<ReturnType<typeof handedOver>>) => Promise<Result<unknown>>> = {
  'a side that leaves': ({ ravi, sideId }) => leaveGathering(ravi.call, sideId),
  'a side that is deleted': ({ meera, sideStoryId }) => meera.call('deleteTurn', { turnId: sideStoryId }),
  'another side': ({ meera, openId }) => addSide(meera.call, openId, 'It was windy'),
}

it.each(Object.entries(AROUND))(
  'a new link for somebody asked instead, and %s, never wait for each other',
  async (_what, change) => {
    const stuck = await meet(async () => {
      const family = await handedOver()
      const { ravi, firstId, lakshmi } = family
      return [() => handOver(ravi.call, firstId, lakshmi, true), () => change(family)]
    })
    expect(stuck).toEqual([])
  },
  240_000,
)

it('a story that goes while somebody adds a side leaves no side behind that belongs to nothing', async () => {
  const stuck = await meet(async () => {
    const { arjun, meera, openId, openStoryId, sideStoryId } = await aFamily(database().pool, people)
    must(await meera.call('deleteTurn', { turnId: sideStoryId }))
    return [() => arjun.call('deleteTurn', { turnId: openStoryId }), () => addSide(meera.call, openId, 'It was hot')]
  })
  expect(stuck).toEqual([])
}, 240_000)

it('a side that was added while two others waited keeps neither of them waiting for the other', async () => {
  // Its id comes before that of the first thread, as happens with random ids.
  const early = `insert into thread (id, circle_id, asked_by, teller_id, gathering_id, side_of, told_under)
    select overlay(gen_random_uuid()::text placing '00000000' from 1)::uuid, circle_id, asked_by, teller_id, gathering_id, id, id
      from thread where id = $1`
  const stopsAt = async (after: number) => {
    const { arjun, meera, openId } = await aFamily(database().pool, people)
    const third = await database().pool.connect()
    try {
      await third.query('begin')
      await third.query('select 1 from thread where id = $1 for update', [openId])
      await third.query(early, [openId])
      const first = port.stop(() => addSide(arjun.call, openId, 'It rained'), { after, onlyHolding: true })
      await endsAlone(database(), first)
      await third.query('commit')
      const { at, goOn, ends } = await first
      const second = addSide(meera.call, openId, 'It was hot')
      await endsAlone(database(), second)
      goOn()
      const all = await Promise.all([ends, second])
      expect(all.map(refusalOf), String(at)).toEqual([null, null])
      return at
    } finally {
      third.release()
    }
  }
  let after = 1
  while ((await stopsAt(after)) !== null) after += 1
  await outside.settle()
  expect(outside.problems).toEqual([])
}, 120_000)

it('at the most sides, everything at once and leaving in between never makes more', async () => {
  const { ravi, arjun, openId, sideId } = await aFamily(database().pool, people)
  const all = await Promise.all([
    leaveGathering(ravi.call, sideId),
    ...Array.from({ length: 8 }, (_, i) => addSide(arjun.call, openId, `Side ${String(i)}`)),
  ])
  expect(all.filter(({ ok }) => ok)).toHaveLength(SIDES_MAX + 1)
  await outside.settle()
  expect(must(await seeGathering(arjun.call, openId)).threads).toHaveLength(SIDES_MAX + 1)
  expect(outside.problems).toEqual([])
})

it('two people asked instead at once: one of them, and one question', async () => {
  const { ravi, arjun, meera, sentId } = await aFamily(database().pool, people)
  const both = await Promise.all([arjun, meera].map((one) => handOver(ravi.call, sentId, one)))
  expect(both.map(refusalOf).toSorted()).toEqual(['not_waiting', null])
  expect(must(await seeGathering(ravi.call, sentId)).waitingFor).toHaveLength(1)
})
