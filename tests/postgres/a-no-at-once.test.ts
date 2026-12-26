import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newPerson } from '../support/circles'
import { allowsAi } from '../support/helper'
import { startMedia } from '../support/media'
import { appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { askerCalled, asksAloud } from '../support/sounds'
import type { World } from '../support/world'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let outside: Outside
beforeEach(async () => {
  const { pool } = database()
  await pool.query(`do $$ begin execute (select 'truncate ' || string_agg(quote_ident(tablename), ', ') || ' cascade'
    from pg_tables where schemaname = 'public'); end $$`)
  outside = createOutside(database())
})
afterEach(async () => {
  await outside.settle()
  expect(outside.problems).toEqual([])
})
/** As much of a world as asking needs. */
const worldOf = (server: Server) =>
  ({
    db: database().pool,
    browser: server.browser,
    upload: outside.files.receive,
    files: outside.files,
    settle: server.settle,
  }) as unknown as World

describe('a no at the very moment', () => {
  it('something is saved: whichever comes first, nothing that AI made is left', async () => {
    const server = outside.startServer()
    const { arjun, circle } = await arjunStartsACircle(server)
    for (let round = 0; round < 30; round += 1) {
      await allowsAi(arjun)
      // A yes has all that was asked before read aloud again, so there can be more than one.
      const saysNo: Promise<unknown>[] = []
      const readAloud = outside.ai.voice.readAloud.bind(outside.ai.voice)
      outside.ai.voice.readAloud = async (input) => {
        const read = await readAloud(input)
        saysNo.push(pause(round % 10).then(() => allowsAi(arjun, false)))
        return read
      }
      const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: false }
      must(await ask(arjun, question))
      await server.settle()
      outside.ai.voice.readAloud = readAloud
      expect(saysNo, 'read aloud').not.toHaveLength(0)
      await Promise.all(saysNo)
      await server.settle()
      const { rows } = await database().pool.query('select kind from derived')
      expect(rows, `round ${String(round)}`).toEqual([])
    }
    // One that was still being written at the no is noted, and goes with the next catch-up.
    const noted = await database().pool.query<{ path: string }>('select path from file_to_delete')
    expect(new Set(noted.rows.map(({ path }) => path))).toEqual(outside.files.stored)
    await server.tick()
    await server.settle()
    expect([...outside.files.stored]).toEqual([])
  }, 60_000)
})

describe('two workers at the same moment', () => {
  it("cannot both take the last of one person's share, nor of the day", async () => {
    const waiting = outside.startServer({
      dailyLimitPaise: 0,
      // Enough to look at all of it.
      safetyPersonDailyPaise: 5000,
      safetyDailyLimitPaise: 10_000,
    })
    const askers = [await askerCalled(worldOf(waiting), 'Arjun'), await askerCalled(worldOf(waiting), 'Meera')]
    for (const asker of askers) for (let i = 0; i < 4; i += 1) await asksAloud(worldOf(waiting), asker, { minutes: 10 })
    await waiting.settle()
    // Ten minutes are 490 paise: one for each of them, and no more for both than two.
    const servers = [1, 2, 3, 4].map(() => outside.startServer({ dailyLimitPaise: 1400, dailySharePaise: 900 }))
    await Promise.all(servers.map((server) => server.tick()))
    await Promise.all(servers.map((server) => server.settle()))
    const { rows } = await database().pool.query<{ author: string; count: number }>(
      `select turn.author_id as author, count(*)::int as count from job join turn on turn.id = turn_id
        where external_id is not null group by 1`,
    )
    expect(rows.map(({ count }) => count)).toEqual([1, 1])
    expect(outside.ai.calls.filter((call) => call === 'transcribe')).toHaveLength(2)
  }, 30_000)

  it('cannot both take the last place for a file', async () => {
    const servers = [1, 2].map(() => outside.startServer({ mediaDailyFilesMax: 3 }))
    const [first, second] = servers
    if (!first || !second) throw new Error('There are two servers')
    const arjun = await newPerson(first, 'Arjun')
    const answers = await Promise.all(
      Array.from({ length: 12 }, () =>
        startMedia(arjun.call, { kind: 'picture', contentType: 'image/jpeg', bytes: 10 }),
      ),
    )
    expect(answers.filter(({ ok }) => ok)).toHaveLength(3)
    expect((await database().pool.query('select 1 from media')).rowCount).toBe(3)
  })
})
