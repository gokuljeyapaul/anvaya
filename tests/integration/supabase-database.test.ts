import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DatabasePort } from '../../api/src/integrations/ports'
import { makeCertificate } from '../support/certificates'
import { createTestDatabase } from '../support/database'
import { aFamily, whatTheySee } from '../support/family'
import { asPrinted } from '../support/housekeeping'
import { DATABASE_PASSWORD, startsPoolers } from '../support/pooler'
import type { Pooler } from '../support/pooler'
import { reaches, reachesDatabases } from '../support/supabase-database'
import { freePort } from '../support/terminal'
import { createWorld } from '../support/world'

const SLOW = 60_000
const PRIVATE = [
  'paati@example.com',
  'the-swallowed-tooth',
  DATABASE_PASSWORD,
  'madeupproject',
  'localhost',
  '127.0.0.1',
]
const startPooler = startsPoolers()
const reach = reachesDatabases()

/** What went wrong, as a log would show it. */
async function failure(work: Promise<unknown>): Promise<string> {
  const outcome = await work.then(
    () => 'nothing went wrong',
    (error: unknown) => error,
  )
  expect(outcome).toBeInstanceOf(Error)
  return asPrinted(outcome)
}

describe('a database over the network', () => {
  let db: PGlite
  let pooler: Pooler
  let database: DatabasePort

  beforeEach(async () => {
    db = await createTestDatabase()
    pooler = await startPooler(db)
    ;({ database } = await reaches(reach, pooler))
  })

  it('leaves nothing behind that a pooler would lose', async () => {
    await database.query('select $1::int', [1])
    await database.query('select $1::int', [1])
    await database.transaction((tx) => tx.query('select $1::int', [1]))
    expect(pooler.named).toEqual([])
    const settings = pooler.queries.filter((sql) =>
      /^\s*(?:re)?set\s+(?!local\b|constraints\b|transaction\b)/i.test(sql),
    )
    expect(settings).toEqual([])
    expect(pooler.queries.filter((sql) => /\b(?:listen|pg_(?:try_)?advisory_lock)\b/i.test(sql))).toEqual([])
  })

  it('uses few connections, however many ask', async () => {
    await Promise.all(Array.from({ length: 100 }, () => database.query('select 1')))
    // Supabase's free plan shares its connections between everything we run.
    expect(pooler.most()).toBeLessThanOrEqual(10)
  })

  it('works again after the database has restarted, and nobody waiting is left hanging', async () => {
    await Promise.all(Array.from({ length: 5 }, () => database.query('select 1')))
    pooler.dropAll()
    await vi.waitFor(() => {
      expect(pooler.open()).toBe(0)
    })
    expect(await database.query('select 1 as one')).toEqual([{ one: 1 }])
  })

  it('undoes a transaction whose connection broke, and never uses that connection again', async () => {
    const add = (on: DatabasePort, name: string) =>
      on.query(`insert into person (name, language) values ($1, 'ta-IN')`, [name])
    for (const breaking of ['here it breaks', 'commit', 'rollback']) {
      pooler.breakOn(breaking)
      const work = database.transaction(async (tx) => {
        await add(tx, 'Raman')
        await tx.query(`select 'here it breaks'`)
        if (breaking === 'rollback') throw new Error('Changed my mind')
      })
      await expect(work).rejects.toThrow(breaking === 'rollback' ? 'Changed my mind' : '')
      expect(await database.query('select name from person')).toEqual([])
    }
    await database.transaction((tx) => add(tx, 'Raman'))
    expect(await database.query('select name from person')).toEqual([{ name: 'Raman' }])
  })

  it('closes every connection when it is done', async () => {
    const mine = await reaches(reach, pooler)
    const before = pooler.open()
    await Promise.all(Array.from({ length: 5 }, () => mine.database.query('select 1')))
    expect(pooler.open()).toBeGreaterThan(before)
    await mine.close()
    await vi.waitFor(() => {
      expect(pooler.open()).toBeLessThanOrEqual(before)
    })
  })

  describe('checks who it is talking to before it says anything', () => {
    it.each(['', '?sslmode=disable', '?sslmode=no-verify', '?sslmode=prefer', '?sslmode=require&uselibpqcompat=true'])(
      'when the address ends in "%s"',
      async (end) => {
        const impostor = await startPooler(db)
        const stolen = async () => (await reach(impostor.url(end), pooler.certificate)).database.query('select 1')
        const shown = await failure(stolen())
        const unknown = async () => (await reach(impostor.url(end))).database.query('select 1')
        const alsoShown = await failure(unknown())
        expect(impostor.toldTooEarly).toEqual([])
        expect(impostor.queries).toEqual([])
        for (const word of PRIVATE) expect(shown + alsoShown).not.toContain(word)
      },
    )

    it('even when the certificate is good, but for somewhere else', async () => {
      const elsewhere = await startPooler(db, makeCertificate('db.elsewhere.example'))
      const { database: wrong } = await reaches(reach, elsewhere)
      await failure(wrong.query('select 1'))
      expect(elsewhere.queries).toEqual([])
    })
  })

  describe('says what went wrong, and never for whom', () => {
    const add = `insert into person (id, name, language) values ($1, $2, 'ta-IN')`
    const ID = '5a1e0c3e-0000-4000-8000-000000000001'

    it.each<[string, string, unknown[], string]>([
      ['the same thing twice', add, [ID, 'the-swallowed-tooth'], '23505'],
      ['something that is not an id', 'select $1::uuid', ['paati@example.com'], '22P02'],
      [
        'a value the table refuses',
        'insert into circle_member (circle_id, person_id, role) values (gen_random_uuid(), gen_random_uuid(), $1)',
        ['paati@example.com'],
        '23514',
      ],
      ['a mistake of ours', `select 'the-swallowed-tooth' from nowhere`, [], '42P01'],
    ])('%s', async (_what, sql, params, code) => {
      await db.query(add, [ID, 'Raman'])
      for (const work of [
        () => database.query(sql, params),
        () => database.transaction((tx) => tx.query(sql, params)),
      ]) {
        const shown = await failure(work())
        // Without this, nobody could find out what is wrong.
        expect(shown).toContain(code)
        for (const word of [...PRIVATE, ID]) expect(shown).not.toContain(word)
      }
    })

    it('a wrong password, and nobody at that address', async () => {
      const wrong = await reach(pooler.url('', 'jaggery-1950'), pooler.certificate)
      const nobody = pooler.url().replace(/:\d+\//, `:${String(await freePort())}/`)
      const gone = await reach(nobody, pooler.certificate)
      for (const { database: broken } of [wrong, gone]) {
        const ask = (on: DatabasePort) => on.query('select $1::text', ['the-swallowed-tooth'])
        for (const work of [() => ask(broken), () => broken.transaction(ask)]) {
          const shown = await failure(work())
          for (const word of [...PRIVATE, 'jaggery-1950']) expect(shown).not.toContain(word)
        }
      }
    })
  })

  it(
    'a whole family can use it, just as on the build machine',
    async () => {
      const world = await createWorld({ db, database })
      const family = await aFamily(world)
      const seen = await whatTheySee(world, family)
      expect(world.problems).toEqual([])
      for (const word of ['Raman family', 'The beach at last', 'And then she laughed.']) expect(seen).toContain(word)
      expect(pooler.queries.length).toBeGreaterThan(100)
      expect(pooler.named).toEqual([])
    },
    SLOW,
  )
})
