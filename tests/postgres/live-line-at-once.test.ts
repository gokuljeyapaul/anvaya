import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { LivePort } from '../../api/src/integrations/ports'
import { newPerson, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { must } from '../support/people'
import { deletePost, writes } from '../support/timelines'
import { realDatabase, transaction } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'
import { endsAlone } from './support/stopping'

const database = realDatabase()

/** Counts, and answers when a test lets it. */
function createLive() {
  const live = {
    rung: [] as string[],
    ended: 0,
    before: (): Promise<void> => Promise.resolve(),
    async ring(name: string) {
      await live.before()
      live.rung.push(name)
    },
    async hangUp() {
      await live.before()
      live.ended += 1
    },
    accept: () => Promise.reject(new Error('Nobody opens a line here')),
  }
  return live satisfies LivePort
}

describe('live lines, and two things at once', () => {
  let outside: Outside
  let server: Server
  let live: ReturnType<typeof createLive>
  let arjun: Someone
  let ravi: Someone
  let meera: Someone
  let circle: Circle

  beforeEach(async () => {
    await database().pool.query('truncate person, circle, change, hang_up cascade')
    outside = createOutside(database())
    live = createLive()
    server = outside.startServer({ live })
    ;[arjun, ravi, meera] = [
      await newPerson(server, 'Arjun'),
      await newPerson(server, 'Ravi'),
      await newPerson(server, 'Meera'),
    ]
    circle = must(await startAlone(arjun.call, 'Raman family'))
    for (const { id } of [ravi, meera]) {
      await database().pool.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
        circle.id,
        id,
      ])
    }
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })

  const count = async (sql: string) => (await database().pool.query(sql)).rows.length
  const waiting = () => count('select 1 from change where rung_at is null')

  /** Everything is rung, and then what these tests are about begins. */
  async function quiet(): Promise<void> {
    await outside.settle()
    await server.tick()
    await outside.settle()
    expect(await waiting()).toBe(0)
    live.rung.length = 0
  }

  it('two changes that ring the same person both get through, and none is rung for ever', async () => {
    for (let time = 0; time < 5; time += 1) {
      const posts = await Promise.all([arjun, ravi].map((one) => writes(one.call, 'Our news', [circle])))
      await quiet()
      // The rings wait for each other, so both have read what is to be heard before either notes that it was.
      let come = 0
      let bothAreHere = (): void => undefined
      const both = new Promise<void>((resolve) => (bothAreHere = resolve))
      live.before = () => {
        come += 1
        if (come >= 4) bothAreHere()
        return Promise.race([both, new Promise<void>((resolve) => setTimeout(resolve, 500))])
      }
      const [one = '', other = ''] = posts
      await Promise.all([deletePost(arjun.call, one).then(must), deletePost(ravi.call, other).then(must)])
      await outside.settle()
      live.before = () => Promise.resolve()
      expect(live.rung.length).toBeGreaterThanOrEqual(2)
      // Whatever one of them had to leave to the other is noted at the latest after the next minute.
      await server.tick()
      expect(await waiting()).toBe(0)
      await quiet()
      await server.tick()
      expect(live.rung).toEqual([])
    }
  })

  it('a ring that is noted while the minute’s work has the same rows waits for nothing, and isn’t lost', async () => {
    await quiet()
    const { pool } = database()
    const postId = await writes(arjun.call, 'Our news', [circle])
    await quiet()
    await transaction(pool, async (tx) => {
      must(await deletePost(arjun.call, postId))
      // As the minute does, when it notes that these were rung, or forgets them.
      const held = await tx.query('select 1 from change where person_id = $1 for update', [meera.id])
      expect(held.length).toBeGreaterThan(0)
      expect(await endsAlone(database(), outside.settle())).toBe(true)
      const again = server.tick()
      expect(await endsAlone(database(), again)).toBe(true)
    })
    await server.tick()
    expect(await waiting()).toBe(0)
    expect(live.rung.length).toBeGreaterThan(0)
  })

  it('the minute forgets old rows while others are rung, and neither waits for the other for ever', async () => {
    await quiet()
    const old = `insert into change (person_id, what, created_at) select person.id, 'new', now() - interval '2 days'
                   from person, generate_series(1, 200)`
    for (let time = 0; time < 5; time += 1) {
      const postId = await writes(arjun.call, 'Our news', [circle])
      await database().pool.query(old)
      await Promise.all([server.tick(), deletePost(arjun.call, postId).then(must), server.tick()])
      await outside.settle()
    }
    await server.tick()
    expect(await waiting()).toBe(0)
    expect(await count(`select 1 from change where created_at < now() - interval '1 day'`)).toBe(0)
  })

  it('a line that has to end is ended by whoever comes first, and then forgotten', async () => {
    await quiet()
    live.before = () => Promise.reject(new Error('Down'))
    must(await meera.call('signOut', {}))
    must(await ravi.call('signOut', {}))
    await outside.settle()
    expect(await count('select 1 from hang_up')).toBe(2)
    expect(outside.problems.splice(0).map(String)).toHaveLength(2)
    live.before = () => Promise.resolve()
    await Promise.all([server.tick(), server.tick(), server.tick()])
    expect(await count('select 1 from hang_up')).toBe(0)
    expect(live.ended).toBeGreaterThanOrEqual(2)
  })
})
