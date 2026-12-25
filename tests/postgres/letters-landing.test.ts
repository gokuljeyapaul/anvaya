import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { leaveCircle, newPerson, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { createClock, goingTo, has, takeBack, writeTo } from '../support/letters'
import type { Clock } from '../support/letters'
import { must } from '../support/people'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
/** Each round is a new race, and any one of them may go wrong. */
const ROUNDS = 10

/** Two copies of the backend, whose clocks may be a moment apart. */
describe('at the very moment a letter lands', () => {
  let outside: Outside
  let early: Server
  let late: Server
  let clocks: { early: Clock; late: Clock }
  let arjun: Someone
  let meera: Someone
  let circle: Circle

  beforeEach(async () => {
    outside = createOutside(database())
    const start = Date.now()
    clocks = { early: createClock(start), late: createClock(start) }
    early = serverWith(clocks.early)
    late = serverWith(clocks.late)
    arjun = await newPerson(early, `Arjun-${crypto.randomUUID().slice(0, 8)}`)
    meera = await newPerson(early, `Meera-${crypto.randomUUID().slice(0, 8)}`)
    circle = must(await startAlone(arjun.call, 'Raman family'))
    await joins()
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })
  const serverWith = ({ now }: Clock) => outside.startServer({ now } as Parameters<Outside['startServer']>[0])
  const joins = () =>
    database().pool.query(
      `insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')
       on conflict (circle_id, person_id) do update set removed_at = null`,
      [circle.id, meera.id],
    )
  /** Sent, and now a millisecond before landing on one server and landed on the other. */
  async function landing(text: string): Promise<string> {
    const at = clocks.early.in({ minutes: 2 })
    const { id } = must(await writeTo(arjun.call, circle, meera, text, { at }))
    clocks.late.set(at)
    clocks.early.set(new Date(clocks.late.now().getTime() - 1).toISOString())
    return id
  }
  /** At the same moment, or in every third round just after the reader has been told. */
  async function besideTheWorker<T>(round: number, change: () => Promise<T>): Promise<T> {
    const telling = late.tick()
    if (round % 3 === 2) await telling
    const [changed] = await Promise.all([change(), telling])
    return changed
  }
  const settle = () => Promise.all([early.settle(), late.settle()])

  it('taking it back wins or loses, but is never both', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const text = `Round ${String(round)}`
      const id = await landing(text)
      const emails = outside.email.sent.length
      const taken = await besideTheWorker(round, () => takeBack(arjun.call, id))
      await settle()
      clocks.early.set(clocks.late.now().toISOString())
      await Promise.all([early.tick(), late.tick()])
      await settle()

      const { letters, coming } = await has(meera.call)
      expect(coming).toBe(0)
      if (!taken.ok) expect(taken.error).toBe('letter_landed')
      expect(letters.includes(text), text).toBe(!taken.ok)
      expect(outside.email.sent.length - emails, 'emails').toBe(taken.ok ? 0 : 1)
    }
  }, 30_000)

  it('leaving stops it or comes too late, and both people are told the same', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const text = `Round ${String(round)}`
      const id = await landing(text)
      const emails = outside.email.sent.length
      must(await besideTheWorker(round, () => leaveCircle(meera.call, circle)))
      await settle()
      clocks.early.set(clocks.late.now().toISOString())
      await Promise.all([early.tick(), late.tick()])
      await settle()
      const landed = (await has(meera.call)).letters.includes(text)
      expect(Object.values(await goingTo(arjun.call, id))).toEqual([landed ? 'landed' : 'not_delivered'])
      expect(outside.email.sent.length - emails, 'emails').toBe(landed ? 1 : 0)
      await joins()
    }
  }, 30_000)

  it('two workers tell its reader once', async () => {
    await landing('Once')
    clocks.early.set(clocks.late.now().toISOString())
    await Promise.all([early.tick(), late.tick(), early.tick(), late.tick()])
    await settle()
    expect(outside.email.sent).toHaveLength(1)
  })
})
