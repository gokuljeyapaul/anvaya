import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import type { CleanUp } from '../support/housekeeping'
import { countOf, daysPass, expectNothingPrivate, SHOW } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { sends } from '../support/media'
import { PAIR } from '../support/storage'
import { createWorld } from '../support/world'
import type { World, WorldOptions } from '../support/world'

vi.setConfig({ testTimeout: 60_000 })

/** A database restored from a backup, or the wrong one, would make a family's newest files look lost. */
describe('a clean-up that finds many lost files', () => {
  let world: World
  let known: string[]

  beforeEach(async () => {
    world = await createWorld({ keep: { unusedUploads: 'never' } })
    known = []
  })

  /** A house where the database knows this many files, and doesn't know that many others. */
  async function house(there: number, lost: number): Promise<void> {
    const { id } = await newPerson(world, 'Diya')
    known = Array.from({ length: there }, (_, i) => `diya/${String(i)}`)
    await world.db.query(
      `insert into media (id, owner_id, kind, content_type, bytes, upload_path, path, status, arrived_at)
       select gen_random_uuid(), $1, 'picture', 'image/jpeg', 1, path || '/sent', path, 'ready', now()
         from unnest($2::text[]) as path`,
      [id, known],
    )
    for (const path of known) await world.files.lose(path)
    for (let i = 0; i < lost; i += 1) await world.files.lose(`gone/${String(i)}`)
    await daysPass(world, 2)
  }
  const left = () => [...world.files.stored].filter((path) => path.startsWith('gone/')).length

  it.each([
    ['four of a few', 5, 4],
    ['more than a tenth', 89, 11],
    ['more than 20, however many there are', 250, 21],
  ])('removes none of them, and says how many: %s', async (_what, there, lost) => {
    await house(there, lost)
    expect(countOf(await world.cleanUp(SHOW), 'lostFiles')).toBe(lost)
    await world.cleanUp()
    expect(left()).toBe(lost)
    const said = world.problems.map(String).join('\n')
    expect(said).toContain(String(lost))
    expectNothingPrivate(said)

    // Somebody has looked, but at another number.
    for (const wrong of [lost - 1, lost + 1, 0]) await world.cleanUp({ confirm: true, lost: wrong })
    expect(left()).toBe(lost)

    world.problems.length = 0
    await world.cleanUp({ confirm: true, lost })
    expect(left()).toBe(0)
    expect(known.every((path) => world.files.stored.has(path))).toBe(true)
    expect(world.problems).toEqual([])
  })

  it.each([
    // A broken upload now and then is nothing to stop for, however small the family.
    ['three of a few', 1, 3],
    ['a tenth', 90, 10],
    ['20 of many', 250, 20],
  ])('removes them by itself when they are no more than usual: %s', async (_what, there, lost) => {
    await house(there, lost)
    await world.cleanUp()
    expect(left()).toBe(0)
    expect(world.problems).toEqual([])
  })

  it('stops for a single one when the database knows of no file at all', async () => {
    await house(0, 1)
    await world.cleanUp()
    expect(left()).toBe(1)
    expect(world.problems.map(String).join('\n')).toMatch(/--lost 1\b/)
    world.problems.length = 0
    await world.cleanUp({ confirm: true, lost: 1 })
    expect(left()).toBe(0)
    expect(world.problems).toEqual([])
  })

  // The number is of all of them, not of one batch or one page.
  it('counts them all before it removes the first', async () => {
    await house(89, 11)
    let removed = 0
    world.files.beforeRemoving = () => {
      removed += 1
      return Promise.resolve()
    }
    await world.cleanUp({ confirm: true, batch: 1 })
    expect(removed).toBe(0)
  })

  it('still clears everything else', async () => {
    await house(5, 5)
    await world.db.exec(
      `insert into event (kind, thing_id, set_aside_at) values ('media_arrived', gen_random_uuid(), now() - interval '100 days')`,
    )
    await world.db.exec(`update event set created_at = now() - interval '100 days'`)
    expect(countOf(await world.cleanUp(), 'failedWork')).toBe(1)
    expect(left()).toBe(5)
  })

  it('keeps every picture that is newer than the backup the database came from', async () => {
    const { call } = await newPerson(world, 'Diya')
    for (let i = 0; i < 6; i += 1) await sends(world, call, jpeg(), { contentType: 'image/jpeg' })
    const before = [...world.files.stored]
    await world.db.exec('delete from media where id <> (select id from media order by created_at limit 1)')
    await daysPass(world, 2)
    await world.cleanUp()
    expect([...world.files.stored]).toEqual(before)
  })
})

/** The bucket and the database each keep the same made-up id, and so know that they belong together. */
describe('a database and a bucket', () => {
  let world: World
  beforeEach(async () => {
    world = await createWorld()
    await world.cleanUp()
    for (let i = 0; i < 20; i += 1) await world.files.lose(`diya/${String(i)}`)
    await daysPass(world, 2)
  })
  const isThere = async () => (await world.files.size(PAIR)) !== null
  const stopsWith = async (lost = 20) => {
    await world.cleanUp({ confirm: true, lost })
    expect(world.files.stored.size).toBe(lost)
    expect(world.problems.length).toBeGreaterThan(0)
    expectNothingPrivate(world.problems.map(String).join('\n'))
    // Nor may anybody wipe the one beside the wrong other.
    await expect(world.wipe({ appName: 'anvaya' })).rejects.toBeInstanceOf(Error)
    expect(world.files.stored.size).toBe(lost)
  }

  it('get their id at the first clean-up, which never clears it away', async () => {
    expect(await isThere()).toBe(true)
    const report = await world.cleanUp({ confirm: true, lost: 20 })
    expect(countOf(report, 'lostFiles')).toBe(20)
    expect(world.files.stored.size).toBe(0)
    expect(await isThere()).toBe(true)
    expect(world.problems).toEqual([])
  })

  it('get none while somebody only looks', async () => {
    const other = await createWorld()
    await other.cleanUp(SHOW)
    expect(await other.files.size(PAIR)).toBeNull()
  })

  it('remove nothing when they have different ids, even when somebody is sure of the number', async () => {
    const content = new TextEncoder().encode(crypto.randomUUID()).buffer
    await world.files.write({ path: PAIR, content, contentType: 'text/plain' })
    await stopsWith()
  })

  it('remove nothing when only the database has one', async () => {
    await world.files.remove([PAIR])
    await stopsWith()
    expect(await isThere(), 'made again without asking').toBe(false)
  })

  it('remove nothing when only the bucket has one', async () => {
    const other = await createWorld()
    await other.cleanUp()
    expect(await other.files.size(PAIR), 'the id in the bucket').not.toBeNull()
    const id = new Uint8Array(await new Response(await other.files.read(PAIR)).arrayBuffer())
    const fresh = await createWorld()
    await fresh.files.write({ path: PAIR, content: id.buffer, contentType: 'text/plain' })
    for (let i = 0; i < 20; i += 1) await fresh.files.lose(`diya/${String(i)}`)
    await daysPass(fresh, 2)
    world = fresh
    await stopsWith()
  })
})

/**
 * Every clean-up writes the next number beside the id, in both. So a database that was put back from a backup is behind
 * its bucket, however much is sent to it afterwards.
 */
describe('a database that was put back from a backup', () => {
  let world: World
  let call: Call
  let before: string[]

  const begin = async (options: WorldOptions = {}) => {
    world = await createWorld(options)
    ;({ call } = await newPerson(world, 'Diya'))
    await world.cleanUp()
  }
  const picture = () => sends(world, call, jpeg(), { contentType: 'image/jpeg' })
  const stored = () => [...world.files.stored].toSorted()

  /** What the database knows about files now. Gives back a way to put just that back. */
  async function backUp(): Promise<() => Promise<void>> {
    const { rows } = await world.db.query<{ pair: string; media: string[] }>(
      `select (select json_agg(storage_pair)::text from storage_pair) as pair,
              (select coalesce(json_agg(id), '[]') from media) as media`,
    )
    const [then] = rows
    if (!then) throw new Error('Nothing was backed up')
    return async () => {
      await world.db.query('delete from media where id <> all($1::uuid[])', [then.media])
      await world.db.exec('delete from storage_pair')
      await world.db.query(
        'insert into storage_pair select * from json_populate_recordset(null::storage_pair, $1::json)',
        [then.pair],
      )
    }
  }

  /** Two pictures are sent after the backup, there is a clean-up, and then the backup is put back. */
  async function putBack() {
    await begin({ keep: { unusedUploads: 'never' } })
    for (let i = 0; i < 25; i += 1) await picture()
    const putItBack = await backUp()
    for (let i = 0; i < 2; i += 1) await picture()
    await daysPass(world, 2)
    await world.cleanUp()
    expect(world.problems).toEqual([])
    await putItBack()
    await picture()
    await daysPass(world, 2)
    before = stored()
  }

  const staysAsItWas = async (input?: CleanUp) => {
    world.problems.length = 0
    await world.cleanUp(input)
    expect(stored()).toEqual(before)
    const said = world.problems.map(String).join('\n')
    expect(said).toMatch(/older than/)
    expect(said).toMatch(/--lost 2\b/)
    expectNothingPrivate(said)
  }

  it('loses no file, although two are few and somebody has sent another since, and it says why', async () => {
    await putBack()
    for (let night = 0; night < 3; night += 1) await staysAsItWas()
    expect(countOf(await world.cleanUp(SHOW), 'lostFiles')).toBe(2)
  })

  it('goes on as usual once somebody has looked and says exactly how many may go', async () => {
    await putBack()
    for (const lost of [0, 1, 3]) await staysAsItWas({ confirm: true, lost })
    world.problems.length = 0
    await world.cleanUp({ confirm: true, lost: 2 })
    expect(world.files.stored.size).toBe(before.length - 2)

    await world.files.lose('gone/later')
    await daysPass(world, 2)
    await world.cleanUp()
    expect(world.files.stored.has('gone/later')).toBe(false)
    expect(world.problems).toEqual([])
  })

  // The backup doesn't know that it was used afterwards.
  it('keeps what looks unused as well, until somebody says that none is lost', async () => {
    await begin()
    await picture()
    const putItBack = await backUp()
    await world.cleanUp()
    await putItBack()
    await daysPass(world, 2)
    await world.cleanUp()
    expect(world.files.stored.size).toBe(1)
    expect(world.problems.map(String).join('\n')).toMatch(/--lost 0\b/)

    world.problems.length = 0
    await world.cleanUp({ confirm: true, lost: 0 })
    expect(world.files.stored.size).toBe(0)
    expect(world.problems).toEqual([])
  })

  it('is not suspected when the bucket was only out of reach for a night', async () => {
    await begin({ keep: { unusedUploads: 'never' } })
    await picture()
    const write = world.files.write.bind(world.files)
    world.files.write = () => Promise.reject(new Error('Out of reach'))
    await world.cleanUp()
    world.files.write = write
    world.problems.length = 0
    for (let night = 0; night < 3; night += 1) {
      await world.files.lose('gone/one')
      await daysPass(world, 2)
      await world.cleanUp()
      expect(world.files.stored.size).toBe(1)
    }
    expect(world.problems).toEqual([])
  })
})
