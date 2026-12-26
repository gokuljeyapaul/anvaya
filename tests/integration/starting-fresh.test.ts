import { beforeEach, describe, expect, it } from 'vitest'
import { clean } from '../../api/src/clean'
import { createTestDatabase } from '../support/database'
import { FAMILIES, forgetMark, leavesThings, opensPlaces, PHRASE } from '../support/places'
import type { APlace } from '../support/places'

const SLOW = 60_000
const SHOW = ['live', 'show']
const EMPTY = ['live', 'empty']
const HERE = ['live', 'families']
const open = opensPlaces()

/** Before families come, the owners try the real address. Afterwards everything they made may go, and never again. */
describe('starting afresh where families will be', () => {
  let place: APlace
  let before: Awaited<ReturnType<APlace['left']>>

  beforeEach(async () => {
    const db = await createTestDatabase()
    await forgetMark(db)
    place = await open(db, 'production')
    await leavesThings(place)
    await db.exec('truncate child_case cascade')
    // Which bucket belongs to this database, as the clean-up of every night notes it.
    const id = crypto.randomUUID()
    await db.query('insert into storage_pair (id) values ($1)', [id])
    place.r2.kept.set('about/pair', { bytes: new TextEncoder().encode(`${id} 0`), contentType: '', at: Date.now() })
    before = await place.left()
  }, SLOW)

  async function refuses(words: string[], more: Record<string, string>, why: RegExp) {
    const { code, said } = await place.run(words, more)
    expect(code, said).toBe(1)
    expect(said).toMatch(why)
    expect(await place.left()).toEqual(before)
  }

  it('shows how much there is, and changes nothing', async () => {
    const { code, said } = await place.run(SHOW)
    expect(code, said).toBe(0)
    for (const line of [/person +2/, /logins +2/, /files +3/]) expect(said).toMatch(line)
    expect(await place.left()).toEqual(before)
  })

  it('removes everybody and everything when the words are exactly right', async () => {
    const { code, said } = await place.run(EMPTY, { PHRASE })
    expect(code, said).toBe(0)
    expect(said).toContain('Nothing is left.')
    expect(await place.left()).toEqual({ rows: 0, logins: 0, files: 0 })
  })

  it.each(['', 'yes', FAMILIES, PHRASE.toUpperCase(), ` ${PHRASE}`, `${PHRASE}.`])(
    'does nothing for other words: %j',
    async (words) => {
      await refuses(EMPTY, { PHRASE: words }, /words/)
    },
  )

  it('never works again once families are here, not even in another way', async () => {
    await refuses(HERE, { PHRASE }, /words/)
    expect((await place.run(HERE, { PHRASE: FAMILIES })).code).toBe(0)
    expect((await place.run(HERE, { PHRASE: FAMILIES })).code).toBe(0)
    before = await place.left()
    await refuses(EMPTY, { PHRASE }, /families/i)
    const said: string[] = []
    expect(await clean(place.settings, ['--wipe', '--app-name', 'anvaya'], (text) => said.push(text))).toBe(1)
    expect(await place.left()).toEqual(before)
    // The database itself holds on to it.
    for (const sql of [
      `update building.purpose set what = 'live'`,
      'delete from building.purpose',
      'truncate building.purpose',
    ]) {
      await expect(place.db.exec(sql)).rejects.toThrow()
    }
  })

  it('nor after an old copy of the database was put back, which has forgotten them', async () => {
    await place.run(HERE, { PHRASE: FAMILIES })
    await forgetMark(place.db)
    before = await place.left()
    await refuses(EMPTY, { PHRASE }, /families/i)
  })

  it('and the clean-up of every night doesn’t take the mark for a lost file', async () => {
    await place.run(HERE, { PHRASE: FAMILIES })
    for (const file of place.r2.kept.values()) file.at -= 5 * 24 * 60 * 60 * 1000
    const said: string[] = []
    expect(await clean(place.settings, ['--confirm', '--lost', '2'], (text) => said.push(text)), said.join('\n')).toBe(
      0,
    )
    expect([...place.r2.kept.keys()].toSorted()).toEqual(['about/families', 'about/pair'])
  })

  it('keeps what the police may need, and says so', async () => {
    await place.db.exec(
      `insert into child_case (kind, thing_id, paths) values ('post', gen_random_uuid(), '{police/file}')`,
    )
    const { code, said } = await place.run(EMPTY, { PHRASE })
    expect(code, said).toBe(0)
    expect(said).toMatch(/police/)
    expect([...place.r2.kept.keys()]).toEqual(['police/file'])
  })

  it('works after an admin has tried things out, and says that what they did stays written down', async () => {
    await place.db.exec(`insert into admin_record (by_id, did) values (gen_random_uuid(), 'came_in')`)
    const { code, said } = await place.run(EMPTY, { PHRASE })
    expect(code, said).toBe(0)
    expect(said).toMatch(/What admins did stays written down/)
    expect((await place.db.query('select 1 from admin_record')).rows).toHaveLength(1)
  })

  it.each([
    ['PLACE', 'testing', /PLACE/],
    ['R2_BUCKET', 'anvaya-test', /-test/],
    ['R2_BUCKET', 'anvaya-staging', /-staging/],
    ['R2_BUCKET', 'families-staging', /-staging/],
    ['R2_BUCKET', 'anvaya-old', /exactly anvaya /],
    ['SUPABASE_URL', 'https://anotherproject.supabase.co', /same project/],
  ])('refuses with %s=%s', async (name, value, why) => {
    for (const words of [SHOW, EMPTY, HERE]) await refuses(words, { PHRASE, [name]: value }, why)
  })

  it('refuses the database of the testing place, and so does a deployment', async () => {
    await place.db.exec(`create schema if not exists building; create table building.purpose (what text);
      insert into building.purpose values ('testing')`)
    for (const [words, phrase] of [
      [EMPTY, PHRASE],
      [HERE, FAMILIES],
      [['live', 'mark'], ''],
    ] as const) {
      await refuses([...words], { PHRASE: phrase }, /for testing/)
    }
  })

  it('needs only the database to say that it is the live one', async () => {
    const { DATABASE_URL, DATABASE_CA } = place.settings
    const only = Object.fromEntries(Object.keys(place.settings).map((name) => [name, undefined]))
    for (let times = 0; times < 2; times += 1) {
      const { code, said } = await place.run(['live', 'mark'], { ...only, DATABASE_URL, DATABASE_CA })
      expect(code, said).toBe(0)
    }
    expect(await place.left()).toEqual(before)
  })

  it('once families are here, a release without a live test goes no further', async () => {
    expect((await place.run(HERE, { PHRASE: FAMILIES })).code).toBe(0)
    const { code, said } = await place.run(['live', 'mark'], { LIVE_TEST: '' })
    expect(code).toBe(1)
    expect(said).toContain('had no live test')
    expect((await place.run(['live', 'mark'], { LIVE_TEST: 'went well' })).code).toBe(0)
  })
})
