import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { aFamily, whatTheySee } from '../support/family'
import type { Family } from '../support/family'
import { clearedIn, clearsAll, daysPass, everything, lineOf, SHOW } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { opens, seeMedia, sends, startMedia } from '../support/media'
import { must } from '../support/people'
import { deletePost } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const JPEG = { contentType: 'image/jpeg' }

describe('comparing files with records', () => {
  let world: World
  let family: Family

  beforeEach(async () => {
    world = await createWorld()
    family = await aFamily(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const pathOf = async (mediaId: string) =>
    (await world.db.query<{ path: string }>('select path from media where id = $1', [mediaId])).rows[0]?.path ?? ''

  it('finds nothing wrong in an ordinary family, even with an upload on its way', async () => {
    must(await startMedia(family.arjun, { kind: 'picture', ...JPEG, bytes: 100 }))
    await daysPass(world, 0.5)
    expect(await world.cleanUp()).toMatchObject({ missingFiles: 0 })
    await daysPass(world, 4000)
    const report = await world.cleanUp()
    expect(report.missingFiles).toBe(0)
    expect(lineOf(report, 'lostFiles')).toMatchObject({ count: 0, bytes: 0 })
  })

  it('removes a file that no record points to once it is a day old, on every page of the list', async () => {
    const before = [...world.files.stored]
    // Some come first in the list, some last.
    const lost = ['0/a', '0/b', '0/c', '0/d', 'zz/e', 'zz/f', 'zz/g']
    for (const path of lost) await world.files.lose(path, 100)
    await daysPass(world, 0.9)
    expect(lineOf(await world.cleanUp(), 'lostFiles')?.count).toBe(0)
    await world.files.lose('0/new')

    await daysPass(world, 0.2)
    const line = { kind: 'lostFiles', count: 7, bytes: 700 }
    expect(lineOf(await world.cleanUp(SHOW), 'lostFiles')).toEqual(line)
    expect(lineOf(await clearsAll(world), 'lostFiles')).toEqual(line)
    expect(world.files.stored).toEqual(new Set([...before, '0/new']))
  })

  it('counts a record whose file is missing once, says so every time, and leaves it alone', async () => {
    await world.files.vanish(await pathOf(family.pictureId))
    const story = (await world.db.query<{ path: string }>(`select audio_path as path from turn where kind = 'story'`))
      .rows
    await world.files.vanish(story[0]?.path ?? '')
    await daysPass(world, 2)

    const before = await everything(world)
    for (const input of [SHOW, { confirm: true }, { confirm: true }]) {
      expect(await world.cleanUp(input)).toMatchObject({ missingFiles: 2 })
    }
    const after = await everything(world)
    for (const table of ['media', 'post', 'post_media', 'turn', 'files']) expect(after[table]).toEqual(before[table])
    expect(must(await seeMedia(family.meera.call, family.pictureId)).id).toBe(family.pictureId)
  })

  it('is not fooled by what arrives while it looks', async () => {
    await daysPass(world, 2)
    let sent = ''
    world.files.afterListing = async () => {
      if (sent !== '') return
      sent = 'on its way'
      sent = await sends(world, family.arjun, jpeg(), JPEG)
    }
    // Its record is newer than the list, so it is neither lost nor missing.
    expect(await world.cleanUp()).toMatchObject({ missingFiles: 0 })
    expect(await opens(world, family.arjun, sent)).not.toBeNull()
  })

  it('reads the records after the list, so a file whose record has just been saved is kept', async () => {
    world = await createWorld({ keep: { unusedUploads: 'never' } })
    family = await aFamily(world)
    const mediaId = await sends(world, family.arjun, jpeg(), JPEG)
    await daysPass(world, 2)
    await world.db.exec(
      `create temporary table held as select * from media where id = '${mediaId}'; delete from media where id = '${mediaId}'`,
    )
    let saved = false
    world.files.afterListing = async () => {
      if (saved) return
      saved = true
      await world.db.exec('insert into media select * from held; drop table held')
    }
    expect(lineOf(await world.cleanUp(), 'lostFiles')?.count).toBe(0)
    expect(saved).toBe(true)
    expect(await opens(world, family.arjun, mediaId)).not.toBeNull()
  })

  it('finishes what deleting could not', async () => {
    world.files.stuck = true
    must(await deletePost(family.meera.call, family.postId))
    await world.settle()
    world.problems.length = 0
    world.files.stuck = false
    await daysPass(world, 2)
    const report = await world.cleanUp()
    expect(report.missingFiles).toBe(0)
    expect(world.files.stored.size).toBe(3)
  })

  it("never touches a family's own things, however old", async () => {
    const before = await whatTheySee(world, family)
    const files = [...world.files.stored]
    const ages = [1, 5, 20].map((years) => years * 365)
    for (const days of ages) {
      await daysPass(world, days)
      expect(clearedIn(await world.cleanUp())).not.toContain('quietCircles')
      await world.tick()
      expect([...world.files.stored]).toEqual(files)
    }
    // Back at the same dates, so looking once more shows whatever went at any age. Looking is what takes long.
    await daysPass(world, -ages.reduce((all, days) => all + days, 0))
    expect(await whatTheySee(world, family)).toEqual(before)
  })
})
