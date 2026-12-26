import { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { forgetMark, leavesThings, opensPlaces, rowsIn, TEST_BUCKET } from '../support/places'
import type { APlace } from '../support/places'

const SLOW = 90_000
const NOTHING = { rows: 0, logins: 0, files: 0 }
const SET_UP = ['testing', 'set-up']
const EMPTY = ['testing', 'empty']
const SHOW = ['testing', 'show']
const open = opensPlaces()

describe('the place for testing', () => {
  // With every table, once the first test has set it up. Starting another takes seconds.
  const db = new PGlite()
  let place: APlace

  beforeEach(async () => {
    place = await open(db)
    const { rows } = await db.query<{ name: string }>(
      `select tablename as name from pg_tables where schemaname = 'public'`,
    )
    if (rows.length > 0) await db.exec(`truncate ${rows.map(({ name }) => name).join(', ')}`)
    await forgetMark(db)
  }, SLOW)

  /** Set up, and somebody has tried things out there. */
  async function used() {
    expect((await place.run(SET_UP)).code).toBe(0)
    expect((await place.run(EMPTY)).code).toBe(0)
    await leavesThings(place)
  }
  async function refuses(words: string[], more: Record<string, string>, why: RegExp) {
    const before = await place.left()
    const asked = place.pooler.queries.length
    const { code, said } = await place.run(words, more)
    expect(code, said).toBe(1)
    expect(said).toMatch(why)
    expect(await place.left()).toEqual(before)
    expect(
      place.pooler.queries
        .slice(asked)
        .filter((sql) => /^\s*(?:truncate|delete|drop|insert|create|update|alter)\b/i.test(sql)),
    ).toEqual([])
    return said
  }

  it(
    'is made from nothing, marked, and empty',
    async () => {
      const { code, said } = await place.run(SET_UP)
      expect(code, said).toBe(0)
      expect((await db.query('select what from building.purpose')).rows).toEqual([{ what: 'testing' }])
      expect((await db.query(`select 1 from pg_tables where tablename = 'person'`)).rows).toHaveLength(1)
      expect(await place.left()).toEqual(NOTHING)
    },
    SLOW,
  )

  it(
    'is emptied of everything, and says how much there was',
    async () => {
      await used()
      const shown = await place.run(SHOW)
      expect(shown.code, shown.said).toBe(0)
      for (const said of [/person +2/, /circle +1/, /logins +2/, /files +3 +6\.0 KB/]) expect(shown.said).toMatch(said)
      expect(await place.left()).toMatchObject({ logins: 2, files: 3 })

      const { code, said } = await place.run(EMPTY)
      expect(code, said).toBe(0)
      expect(said).toContain('Nothing is left.')
      expect(await place.left()).toEqual(NOTHING)
    },
    SLOW,
  )

  it(
    'is left alone when there is nothing in it',
    async () => {
      await place.run(SET_UP)
      await place.run(EMPTY)
      const [asked, steps] = [place.supabase.asked.length, place.r2.steps.length]
      const { code, said } = await place.run(EMPTY)
      expect(code).toBe(0)
      expect(said).toContain('Nothing is there')
      // Listing files is what R2 counts most dearly.
      expect(place.r2.steps.slice(steps)).toEqual(['list'])
      expect(place.supabase.asked.slice(asked)).toEqual(['GET /admin/users'])
    },
    SLOW,
  )

  describe('is never taken for another', () => {
    it.each([SHOW, EMPTY])(
      'without the mark: %s %s',
      async (...words) => {
        await used()
        await forgetMark(db)
        await refuses(words, {}, /isn't marked as the place for testing/)
        await db.exec('create table building.purpose (what text)')
        await refuses(words, {}, /mark/)
      },
      SLOW,
    )

    it(
      'and is not marked when anybody or anything is there',
      async () => {
        const alone: (() => Promise<unknown>)[] = [
          () => db.exec(`insert into person (name, language) values ('Raman', 'ta-IN')`),
          () => Promise.resolve(place.r2.kept.set('raman/tooth', { bytes: new Uint8Array(1), contentType: '', at: 0 })),
          () => Promise.resolve(place.supabase.logins.push({ id: 'one', email: 'raman@example.com', password: '' })),
        ]
        await place.run(SET_UP)
        for (const leaves of alone) {
          await forgetMark(db)
          await db.exec('truncate person cascade')
          place.r2.kept.clear()
          place.supabase.logins.splice(0)
          await leaves()
          await refuses(SET_UP, {}, /isn't empty/)
        }
      },
      SLOW,
    )

    it.each(['live', 'families'])(
      'when the same project was saved in both environments, and it is %s',
      async (what) => {
        await place.run(SET_UP)
        await forgetMark(db)
        const mine = await open(db, 'production')
        expect((await mine.run(['live', 'mark'])).code).toBe(0)
        if (what === 'families')
          expect((await mine.run(['live', 'families'], { PHRASE: 'families are here' })).code).toBe(0)
        // Even while nobody is there yet.
        for (const words of [SET_UP, SHOW, EMPTY]) await refuses(words, {}, /the live app/)
      },
      SLOW,
    )

    it.each([
      ['PLACE', 'production', /environment/],
      ['PLACE', '', /environment/],
      ['R2_BUCKET', 'anvaya', /-test/],
      ['R2_BUCKET', 'anvaya-test-old', /-test/],
      ['R2_BUCKET', '', /R2_BUCKET/],
      ['SUPABASE_URL', 'https://anotherproject.supabase.co', /same project/],
      ['SUPABASE_URL', 'https://madeupproject.supabase.co.example.com', /same project/],
      ['DATABASE', 'memory', /DATABASE/],
      ['FILES', 'folder', /FILES/],
      ['SIGN_IN', 'rehearsal', /SIGN_IN/],
    ])(
      'with %s=%s',
      async (name, value, why) => {
        await used()
        for (const words of [SET_UP, SHOW, EMPTY]) {
          const [queries, steps, asked] = [
            place.pooler.queries.length,
            place.r2.steps.length,
            place.supabase.asked.length,
          ]
          await refuses(words, { [name]: value }, why)
          // It didn't even look.
          expect([place.pooler.queries.length, place.r2.steps.length, place.supabase.asked.length]).toEqual([
            queries,
            steps,
            asked,
          ])
        }
      },
      SLOW,
    )

    it(
      'when it isn’t clear what was meant',
      async () => {
        await used()
        for (const words of [[], ['empty'], ['testing'], ['testing', 'wipe'], ['live', 'set-up'], [...EMPTY, 'now']]) {
          await refuses(words, {}, /How to use it/)
        }
      },
      SLOW,
    )
  })

  describe('after something went wrong', () => {
    it(
      'is emptied by the next run when a clean-up stopped halfway',
      async () => {
        await used()
        place.r2.answers.set('remove', () => new Response(null, { status: 503 }))
        const half = await place.run(EMPTY)
        expect(half.code).toBe(1)
        expect(half.said).toMatch(/files/)
        expect(await place.left()).toMatchObject({ rows: 0, logins: 0 })
        place.r2.answers.clear()
        expect((await place.run(SET_UP, { RUN: 'two' })).code).toBe(0)
        expect(await place.left()).toEqual(NOTHING)
      },
      SLOW,
    )

    it(
      'says so when something is still there at the end',
      async () => {
        await used()
        // Says that it is gone, and it isn't.
        place.r2.answers.set('remove', () => new Response(null, { status: 204 }))
        const { code, said } = await place.run(EMPTY)
        expect(code).toBe(1)
        expect(said).toMatch(/files +3/)
        expect(said).not.toContain('Nothing is left')
      },
      SLOW,
    )

    it(
      'is emptied as far as it goes when the sign-in service is down',
      async () => {
        await used()
        place.supabase.answer = () => new Response('raman@example.com', { status: 500 })
        expect((await place.run(EMPTY)).code).toBe(1)
        place.supabase.answer = null
        expect((await place.run(EMPTY)).code).toBe(0)
        expect(await place.left()).toEqual(NOTHING)
      },
      SLOW,
    )
  })

  describe('is used by one at a time, and not too often', () => {
    it(
      'so a second one waits its turn, and nobody empties it under the first',
      async () => {
        expect((await place.run(SET_UP, { RUN: 'one' })).code).toBe(0)
        await leavesThings(place)
        await refuses(['testing', 'set-up'], { RUN: 'two' }, /being used/)
        await refuses(EMPTY, { RUN: 'two' }, /being used/)
        expect((await place.run(EMPTY, { RUN: 'one' })).code).toBe(0)
        expect((await place.run(SET_UP, { RUN: 'two' })).code).toBe(0)
      },
      SLOW,
    )

    it(
      'and of two that begin at the same moment, only one does',
      async () => {
        await place.run(SET_UP, { RUN: 'none' })
        await place.run(EMPTY, { RUN: 'none' })
        const both = await Promise.all(['one', 'two'].map((RUN) => place.run(SET_UP, { RUN })))
        expect(both.map(({ code }) => code).toSorted()).toEqual([0, 1])
      },
      SLOW,
    )

    it(
      'and one whose machine died stops nobody for long',
      async () => {
        await place.run(SET_UP, { RUN: 'one' })
        await leavesThings(place)
        await db.exec(`update building.live_test set began_at = began_at - interval '46 minutes'`)
        expect((await place.run(EMPTY, { RUN: 'two' })).code).toBe(0)
        expect(await place.left()).toEqual(NOTHING)
      },
      SLOW,
    )

    it(
      'and no more than a few times in a day, however they ended',
      async () => {
        let runs = 0
        for (; runs < 20; runs += 1) {
          const RUN = `run-${String(runs)}`
          const { code, said } = await place.run(SET_UP, { RUN })
          if (code !== 0) {
            expect(said).toMatch(/today/)
            break
          }
          await place.run(EMPTY, { RUN })
        }
        expect(runs).toBe(3)
        await db.exec(`update building.live_test set began_at = began_at - interval '25 hours'`)
        expect((await place.run(SET_UP, { RUN: 'tomorrow' })).code).toBe(0)
        await place.run(EMPTY, { RUN: 'tomorrow' })

        await db.exec(`insert into building.live_test select 'before', now() - n * interval '15 hours', now()
          from generate_series(2, 45) n`)
        const { code, said } = await place.run(SET_UP, { RUN: 'more' })
        expect(code).toBe(1)
        expect(said).toMatch(/31 days/)
      },
      SLOW,
    )
  })

  it(
    'names nothing when a service talks too much',
    async () => {
      await used()
      place.pooler.breakOn('count(*)')
      expect((await place.run(SHOW)).code).toBe(1)
      place.r2.answers.set('list', () => new Response('raman@example.com madeupproject', { status: 500 }))
      expect((await place.run(SHOW)).code).toBe(1)
      expect((await place.run(SHOW, { DATABASE_URL: 'madeupproject' })).code).toBe(1)
      expect(TEST_BUCKET.endsWith('-test')).toBe(true)
      expect(await rowsIn(db)).toBeGreaterThan(0)
    },
    SLOW,
  )
})
