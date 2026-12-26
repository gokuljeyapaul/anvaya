import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { aFamily, whatTheySee } from '../support/family'
import { clearsAll, countOf, daysPass, everything, forgetTries, KINDS, lineOf, SHOW } from '../support/housekeeping'
import type { Kind } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { opens, sends, startMedia, uploads } from '../support/media'
import { must } from '../support/people'
import { createPost } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

const JPEG = { contentType: 'image/jpeg' }
const NOT_YET = Symbol('not yet')

describe('a clean-up', () => {
  let world: World
  let diya: Call

  beforeEach(async () => {
    world = await createWorld()
    diya = (await newPerson(world, 'Diya')).call
  })

  /** Two things of each kind to clear, a day or more too old. */
  async function aMess(): Promise<void> {
    await forgetTries(world)
    await world.db.exec(`
      insert into event (kind, thing_id, set_aside_at) select 'media_arrived', gen_random_uuid(), now() from generate_series(1, 2);
      insert into spending (day, paise) values (current_date - 1, 1), (current_date - 2, 1)`)
    await world.db.exec(`
      insert into circle (name) values ('Gone quiet');
      insert into invitation (circle_id, invited_by, email, token_hash, expires_at, name, call_name, language)
        select circle.id, person.id, 'kavya@example.com', repeat(n::text, 64), now(), 'Kavya', 'Kavya', 'ta-IN'
          from circle, person, generate_series(1, 2) n where circle.name = 'Gone quiet' and person.name = 'Diya'`)
    // What was looked at when the names were given is a record too.
    await world.db.exec('truncate safety_look')
    await daysPass(world, 100)
    for (let i = 0; i < 2; i += 1) await uploads(world, diya, jpeg(), JPEG)
    for (const path of ['0/lost', 'zz/lost']) await world.files.lose(path, 50)
    await daysPass(world, 2)
  }
  const MESS: Kind[] = ['unusedUploads', 'lostFiles', 'endedLinks', 'failedWork', 'records']

  it('only shows what would go, until it is confirmed', async () => {
    await aMess()
    const before = await everything(world)
    const shown = await world.cleanUp(SHOW)
    expect(await everything(world)).toEqual(before)
    expect(shown.lines.map(({ kind }) => kind)).toEqual(KINDS)
    for (const kind of MESS) expect(countOf(shown, kind), kind).toBe(2)
    expect(lineOf(shown, 'unusedUploads')?.bytes).toBe(2 * jpeg().length)
    expect(lineOf(shown, 'lostFiles')?.bytes).toBe(100)

    expect(await clearsAll(world)).toEqual(shown)
    expect(world.files.stored.size).toBe(0)
    const again = await world.cleanUp()
    expect(again.lines).toEqual(KINDS.map((kind) => ({ kind, count: 0, bytes: 0 })))
    expect(world.problems).toEqual([])
  })

  it('works in small batches, and still gets to the end', async () => {
    for (let i = 0; i < 24; i += 1) must(await startMedia(diya, { kind: 'picture', ...JPEG, bytes: 100 }))
    await world.db.exec(
      `insert into event (kind, thing_id, set_aside_at) select 'media_arrived', gen_random_uuid(), now() from generate_series(1, 24)`,
    )
    await daysPass(world, 40)
    world.changed.length = 0
    const report = await world.cleanUp({ confirm: true, batch: 2 })
    for (const kind of ['unusedUploads', 'failedWork'] as const) expect(countOf(report, kind)).toBe(24)
    // A few rows for each thing, but never all of them at once.
    expect(Math.max(...world.changed)).toBeLessThan(24)
  })

  it('does not make a family wait, even while storage is slow', async () => {
    await aMess()
    const waits: unknown[] = []
    const use = async () => {
      // Whoever holds on to the database now would keep Diya waiting for ever.
      const late = new Promise((resolve) => setTimeout(resolve, 1000, NOT_YET))
      if (waits.length < 6) waits.push(await Promise.race([atHome(diya), late]))
    }
    world.files.beforeRemoving = use
    world.files.afterListing = use
    await clearsAll(world)
    expect(waits).toHaveLength(6)
    for (const home of waits) expect(home).toMatchObject({ ok: true })
  })

  it('is safe when two run at the same moment', async () => {
    await aMess()
    // How many are lost changes while the other one works, and then neither would be sure.
    for (const path of ['0/lost', 'zz/lost']) await world.files.vanish(path)
    const family = await aFamily(world)
    const before = await whatTheySee(world, family)
    const reports = await Promise.all([world.cleanUp(), world.cleanUp()])
    for (const kind of ['unusedUploads', 'endedLinks', 'failedWork'] as const) {
      expect(
        reports.reduce((sum, report) => sum + (countOf(report, kind) ?? 0), 0),
        kind,
      ).toBe(2)
    }
    expect(await whatTheySee(world, family)).toEqual(before)
    expect(world.problems).toEqual([])
    const left = await world.cleanUp(SHOW)
    for (const kind of MESS) expect(countOf(left, kind), kind).toBe(0)
    // A whole family, and twice all that each of them can see.
  }, 15_000)

  it('can be stopped anywhere, and the next one finishes the work', async () => {
    const family = await aFamily(world)
    await aMess()
    const before = await whatTheySee(world, family)
    const files = world.files.stored.size - 4
    let stopped = true
    let stops = 0
    for (; stopped; stops += 1) {
      stopped = false
      let left = stops
      world.beforeQuery = () => {
        stopped ||= left === 0
        if (stopped) throw new Error('The connection was lost')
        left -= 1
      }
      // It may give up or carry on with what it can. Either is fine.
      await clearsAll(world).catch(() => null)
      world.beforeQuery = () => undefined
      expect(stops, 'times stopped').toBeLessThan(300)
    }
    expect(stops).toBeGreaterThan(5)

    world.problems.length = 0
    // Whatever lost its record on the way is a lost file by tomorrow.
    await daysPass(world, 2)
    await clearsAll(world)
    expect(world.files.stored.size).toBe(files)
    const left = await world.cleanUp(SHOW)
    for (const kind of MESS.filter((one) => one !== 'records')) expect(countOf(left, kind), kind).toBe(0)
    expect(await world.cleanUp()).toMatchObject({ missingFiles: 0 })
    expect(JSON.parse(await whatTheySee(world, family))).toHaveLength((JSON.parse(before) as unknown[]).length)
    expect(world.problems).toEqual([])
  }, 60_000)

  it('carries on when storage refuses some files, and removes them next time', async () => {
    await aMess()
    const [first = ''] = world.files.stored
    for (const path of [first, '0/lost']) world.files.stuckOn.add(path)
    await clearsAll(world)
    expect(world.files.stored).toEqual(world.files.stuckOn)
    expect(world.problems.length).toBeGreaterThan(0)

    world.problems.length = 0
    world.files.stuckOn.clear()
    await clearsAll(world)
    expect(world.files.stored.size).toBe(0)
    expect(world.problems).toEqual([])
  })

  it('never takes a picture that somebody is just putting to use', async () => {
    const outcomes = new Set<boolean>()
    for (let moment = 0; moment < 25; moment += 1) {
      const mediaId = await sends(world, diya, jpeg(), JPEG)
      await daysPass(world, 2)
      let left = moment
      let posting: ReturnType<typeof createPost> | undefined
      world.beforeQuery = () => {
        left -= 1
        // Not waited for, because the database may be busy with this very change.
        if (left < 0) posting ??= createPost(diya, { text: 'At last', mediaIds: [mediaId] })
      }
      await world.cleanUp()
      world.beforeQuery = () => undefined
      const post = await (posting ?? createPost(diya, { text: 'At last', mediaIds: [mediaId] }))
      await world.settle()
      outcomes.add(post.ok)
      if (post.ok) expect(await opens(world, diya, mediaId), `at query ${String(moment)}`).not.toBeNull()
      else expect(post.error).toBe('invalid_request')
    }
    expect(outcomes).toEqual(new Set([true, false]))
    expect(world.problems).toEqual([])
  }, 30_000)
})
