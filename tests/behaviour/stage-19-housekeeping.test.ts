import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PASSWORD } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { aFamily, whatTheySee } from '../support/family'
import type { Family } from '../support/family'
import {
  clearsAll,
  clearedIn,
  countOf,
  daysPass,
  everything,
  expectNothingPrivate,
  KEPT,
  KINDS,
  lineOf,
  SHOW,
  tablesInUse,
  wordsIn,
} from '../support/housekeeping'
import { startsLocally, watchTerminal } from '../support/local'
import { jpeg } from '../support/made/jpeg'
import { uploads } from '../support/media'
import { must } from '../support/people'
import { sees } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

const start = startsLocally()

describe('19. Housekeeping', () => {
  let world: World
  let family: Family

  beforeEach(async () => {
    world = await createWorld()
    family = await aFamily(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const upload = () => uploads(world, family.arjun, jpeg(), { contentType: 'image/jpeg' })

  it('19.1 Every kind of thing below has its own setting, in days or `never`. A wrong value stops the app from starting.', async () => {
    watchTerminal()
    const memory = { DATABASE: 'memory', FILES: 'memory' }
    for (const [name] of Object.values(KEPT)) {
      await expect(start({ ...memory, [name]: 'soon' }), name).rejects.toThrow(name)
    }
    await start({ ...memory, KEEP_RECORDS: '10', KEEP_QUIET_CIRCLES: 'never' })
  }, 30_000)

  it('19.2 Asking for a clean-up by hand first shows only what would go: how many and how big, never a name or a word. Nothing goes until it is confirmed.', async () => {
    await upload()
    await daysPass(world, 2)
    const before = await everything(world)
    const shown = await world.cleanUp(SHOW)
    expect(lineOf(shown, 'unusedUploads')).toEqual({ kind: 'unusedUploads', count: 1, bytes: jpeg().length })
    expectNothingPrivate(JSON.stringify(shown), await wordsIn(world))
    expect(await everything(world)).toEqual(before)
    expect(await world.cleanUp()).toEqual(shown)
    expect(countOf(await world.cleanUp(SHOW), 'unusedUploads')).toBe(0)
  })

  it('19.3 It works in small batches, can be stopped and run again safely, and never holds up families using the app.', async () => {
    for (let i = 0; i < 5; i += 1) await upload()
    await daysPass(world, 2)
    const files = world.files.stored.size
    let removed = 0
    world.files.beforeRemoving = async () => {
      must(await atHome(family.arjun))
      removed += 1
      if (removed > 2) throw new Error('Stopped')
    }
    await world.cleanUp({ confirm: true, batch: 2 }).catch(() => null)
    expect(world.files.stored.size).toBeGreaterThan(files - 5)
    world.problems.length = 0
    world.files.beforeRemoving = () => Promise.resolve()
    await world.cleanUp({ confirm: true, batch: 2 })
    expect(world.files.stored.size).toBe(files - 5)
  })

  it('19.4 It finds files that no record points to, and records whose file is missing. The first are removed after a day, but when more than 20, or more than one in ten, look lost, none is, until somebody confirms how many. The second are reported, never guessed at.', async () => {
    await world.files.lose('nobody/knows', 70)
    const { rows } = await world.db.query<{ path: string }>('select path from media where id = $1', [family.pictureId])
    await world.files.vanish(rows[0]?.path ?? '')
    expect(countOf(await world.cleanUp(), 'lostFiles')).toBe(0)
    await daysPass(world, 2)
    const report = await clearsAll(world)
    expect(lineOf(report, 'lostFiles')).toEqual({ kind: 'lostFiles', count: 1, bytes: 70 })
    expect(report.missingFiles).toBe(1)
    expect(world.files.stored.has('nobody/knows')).toBe(false)
    expect(await sees(family.meera.call)).toContain('The beach at last')
  })

  it("19.5 A family's own things are never cleared by age unless that setting has been turned on. It is off by default.", async () => {
    await daysPass(world, 10 * 365)
    const before = await whatTheySee(world, family)
    await world.cleanUp()
    expect(await whatTheySee(world, family)).toEqual(before)

    world.change({ keep: { quietCircles: 365 } })
    await daysPass(world, 366)
    expect(countOf(await world.cleanUp(), 'quietCircles')).toBe(2)
    expect(must(await atHome(family.arjun)).circles).toEqual([])
    // Looking twice at all that three people can see takes most of it. The clean-up takes next to nothing.
  }, 15_000)

  it('19.6 Closing a circle removes everything in it, everywhere. So does closing an account, apart from what belongs to other people.', async () => {
    const { arjun, meera, circle, cousins, storyId } = family
    must(await closeAccount(meera.call, { password: PASSWORD }))
    must(await arjun('play', { turnId: storyId }))
    expect(await sees(arjun)).not.toContain('The beach at last')

    must(await closeCircle(arjun, circle, circle.name))
    must(await closeCircle(arjun, cousins, cousins.name))
    await world.settle()
    expect(must(await atHome(arjun)).circles).toEqual([])
    expect(await sees(arjun)).toEqual([])
    expect(world.files.stored.size).toBe(0)
  })

  it("19.7 Everything can be wiped in one go when the hackathon ends. In the live app that needs the app's name typed in, and is never run by a schedule.", async () => {
    const before = await everything(world)
    await expect(world.wipe({ appName: 'yes' })).rejects.toThrow()
    expect(await everything(world)).toEqual(before)
    await world.wipe({ appName: 'anvaya' })
    expect(await tablesInUse(world)).toEqual([])
    expect(world.files.stored.size).toBe(0)
  })

  it('19.8 Each run leaves a short record of what kind, how many and when, and nothing else.', async () => {
    await upload()
    await daysPass(world, 2)
    const privately = await wordsIn(world)
    const before = await everything(world)
    expect(clearedIn(await world.cleanUp())).toEqual(['unusedUploads'])
    const after = await everything(world)
    // There is nothing left to clear, so all a second run adds is its record.
    await world.cleanUp()
    const later = await everything(world)
    const added = Object.keys(after)
      .filter((table) => (later[table]?.length ?? 0) > (after[table]?.length ?? 0))
      .flatMap((table) => (after[table] ?? []).filter((row) => !before[table]?.includes(row)))
    expect(added.length).toBeGreaterThan(0)
    const record = added.join('\n').replaceAll(/"id": ?"[\da-f-]{36}",? ?/g, '')
    expect(KINDS.some((kind) => record.includes(kind))).toBe(true)
    expectNothingPrivate(record, privately)
  })
})
