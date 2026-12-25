import { randomUUID } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { DatabasePort } from '../../api/src/integrations/ports'

/** What Anvaya relies on, whichever Postgres is behind it. */
export function keepsTheDatabasePromise(open: () => Promise<DatabasePort>): void {
  let db: DatabasePort
  let table: string

  beforeAll(async () => {
    db = await open()
    table = `promise_${randomUUID().replaceAll('-', '')}`
    await db.query(`create table ${table} (name text primary key)`)
  }, 60_000)
  afterEach(() => vi.unstubAllEnvs())
  const add = (on: DatabasePort, name: string) => on.query(`insert into ${table} values ($1)`, [name])
  const names = async () =>
    (await db.query<{ name: string }>(`select name from ${table} order by 1`)).map(({ name }) => name)

  it('gives back every kind of value in the same shape, wherever the computer is', async () => {
    vi.stubEnv('TZ', 'Asia/Kolkata')
    expect(new Date(2026, 0, 2).toISOString()).toBe('2026-01-01T18:30:00.000Z')
    const [row] = await db.query(`select count(*) as counted, 9007199254740991::bigint as big, sum(2::int) as added,
      1.5::numeric as exact, 1.5::float8 as about, true as yes, null as nothing, '{"a":[1,"b"]}'::jsonb as json,
      '2026-01-02T03:04:05.678Z'::timestamptz as moment, '2026-01-02'::date as day,
      array['a','b']::text[] as texts, array[1,2]::int[] as numbers,
      array['5a1e0c3e-0000-4000-8000-000000000001']::uuid[] as ids`)
    expect(row).toEqual({
      counted: 1,
      big: 9007199254740991,
      added: 2,
      exact: '1.5',
      about: 1.5,
      yes: true,
      nothing: null,
      json: { a: [1, 'b'] },
      moment: new Date('2026-01-02T03:04:05.678Z'),
      day: new Date('2026-01-02T00:00:00.000Z'),
      texts: ['a', 'b'],
      numbers: [1, 2],
      ids: ['5a1e0c3e-0000-4000-8000-000000000001'],
    })
  })

  it.each([
    ['text', 'Paati\'s "tooth"; drop table person; -- $1 பல்', undefined],
    ['int', 5, undefined],
    ['boolean', false, undefined],
    ['timestamptz', new Date('1974-06-02T23:59:59.999Z'), undefined],
    ['text[]', ['a,b', '{"c"}', '', 'பல்'], undefined],
    ['text[]', [], undefined],
    ['jsonb', '{"scenes":[1,2]}', { scenes: [1, 2] }],
    ['jsonb', { scenes: [1, 2] }, undefined],
    ['text', null, undefined],
  ])('takes %s as it was given: %j', async (type, given, back) => {
    expect(await db.query(`select $1::${type} as value`, [given])).toEqual([{ value: back ?? given }])
  })

  it('does everything in a transaction or none of it, and says why', async () => {
    const why = new Error('Changed my mind')
    const answer = await db.transaction(async (tx) => {
      await add(tx, 'one')
      await tx.transaction((inner) => add(inner, 'two'))
      return 'done'
    })
    expect(answer).toBe('done')
    const failing = db.transaction(async (tx) => {
      await add(tx, 'three')
      throw why
    })
    await expect(failing).rejects.toBe(why)
    await expect(
      db.transaction(async (tx) => {
        await add(tx, 'four')
        await add(tx, 'one')
      }),
    ).rejects.toThrow()
    expect(await names()).toEqual(['one', 'two'])
  })

  it('says so when something in a transaction failed, even if nobody minded, because then nothing was kept', async () => {
    const work = db.transaction(async (tx) => {
      await add(tx, 'seven')
      await tx.query('select no_such_thing').catch(() => undefined)
      return 'saved'
    })
    await expect(work).rejects.toThrow()
    expect(await names()).not.toContain('seven')
  })

  it('does nothing more for a transaction that has been undone, though the rest of it is still going', async () => {
    let tooLate: Promise<unknown> = Promise.resolve()
    const work = db.transaction((tx) => {
      tooLate = pause(50).then(() => add(tx, 'eight'))
      return Promise.all([tx.query('select no_such_thing'), add(tx, 'nine'), tooLate])
    })
    await expect(work).rejects.toThrow()
    await expect(tooLate).rejects.toThrow()
    const kept = await names()
    for (const name of ['eight', 'nine']) expect(kept).not.toContain(name)
  })

  it('goes on working after many failures, inside a transaction and outside', async () => {
    for (let i = 0; i < 40; i++) {
      await expect(db.query('select no_such_thing')).rejects.toThrow()
      await expect(db.transaction((tx) => tx.query('select no_such_thing'))).rejects.toThrow()
      await expect(db.transaction(() => Promise.reject(new Error('No')))).rejects.toThrow('No')
    }
    expect(await db.query('select 1 as one')).toEqual([{ one: 1 }])
  })

  it('answers many who ask at once, and never mixes them up', async () => {
    const asked = Array.from({ length: 60 }, (_, i) => i)
    const answers = await Promise.all(
      asked.map(async (i) => {
        if (i % 2 === 0) return db.query<{ i: number }>('select $1::int as i', [i])
        return db.transaction(async (tx) => {
          await tx.query('select 1')
          return tx.query<{ i: number }>('select $1::int as i', [i])
        })
      }),
    )
    expect(answers.map(([row]) => row?.i)).toEqual(asked)
  })
}
