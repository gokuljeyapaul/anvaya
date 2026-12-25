import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, updateProfile } from '../support/circles'
import { hoursPass } from '../support/events'
import { hiddenIn } from '../support/made/hidden'
import { jpeg } from '../support/made/jpeg'
import { deleteMedia, finishMedia, opens, seeMedia, sends, startMedia, uploads } from '../support/media'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const JPEG = { contentType: 'image/jpeg' }
const HIDDEN = { ok: false, error: 'not_found' }

describe('files nobody needs any more', () => {
  let world: World
  let arjun: Call

  beforeEach(async () => {
    world = await createWorld()
    arjun = (await newPerson(world, 'Arjun')).call
  })
  const files = () => [...world.files.stored]

  describe('after a day', () => {
    afterEach(() => {
      expect(world.problems).toEqual([])
    })

    it('are cleared when they were never finished, or never used', async () => {
      const unfinished = await uploads(world, arjun, jpeg(), JPEG)
      const unused = await sends(world, arjun, jpeg(), JPEG)
      const refused = await sends(world, arjun, new Uint8Array(100), JPEG)
      const neverSent = must(await startMedia(arjun, { kind: 'picture', ...JPEG, bytes: 100 })).mediaId

      await hoursPass(world.db, 23)
      await world.cleanUp()
      expect(files()).toHaveLength(2)
      expect(await opens(world, arjun, unused)).not.toBeNull()

      await hoursPass(world.db, 2)
      await world.cleanUp()
      expect(files()).toEqual([])
      for (const mediaId of [unfinished, unused, refused, neverSent]) {
        expect(await seeMedia(arjun, mediaId)).toEqual(HIDDEN)
      }
    })

    it('are kept while something still uses them', async () => {
      const pictureId = await sends(world, arjun, jpeg(), JPEG)
      const profile = { name: 'Arjun', language: 'en-IN', city: null, timeZone: null }
      must(await updateProfile(arjun, { ...profile, pictureId }))
      await hoursPass(world.db, 24 * 400)
      await world.cleanUp()
      expect(await opens(world, arjun, pictureId)).not.toBeNull()
    })
  })

  it.each(['beforeWriting', 'afterWriting'] as const)(
    'leave nothing behind when deleted while being cleaned: %s',
    async (moment) => {
      const mediaId = await uploads(world, arjun, jpeg(), JPEG)
      let deleted = false
      world.files[moment] = async () => {
        if (deleted) return
        deleted = true
        must(await deleteMedia(arjun, mediaId))
        // Gives the files time to go first. It is fine if they are only removed later.
        await vi.waitUntil(() => files().length === 0, { timeout: 500 }).catch(() => null)
      }
      must(await finishMedia(arjun, mediaId))
      await world.settle()
      await world.tick()

      expect(deleted).toBe(true)
      expect(files()).toEqual([])
      expect(await seeMedia(arjun, mediaId)).toEqual(HIDDEN)
    },
  )

  it('are really gone in the end, even when storage was busy', async () => {
    const mediaId = await sends(world, arjun, jpeg(), JPEG)
    world.files.stuck = true
    must(await deleteMedia(arjun, mediaId))
    await world.settle()
    expect(await seeMedia(arjun, mediaId)).toEqual(HIDDEN)
    expect(files()).toHaveLength(1)

    world.files.stuck = false
    await world.tick()
    expect(files()).toEqual([])
  })

  // An upload link works for an hour, and the untouched file it brought is gone by then.
  it('include a file sent again after the first was cleaned, which nobody ever sees', async () => {
    const file = jpeg()
    const { mediaId, uploadUrl } = must(await startMedia(arjun, { kind: 'picture', ...JPEG, bytes: file.length }))
    world.upload(uploadUrl, file)
    must(await finishMedia(arjun, mediaId))
    await world.settle()
    world.upload(uploadUrl, jpeg({ orientation: 3 }))
    must(await finishMedia(arjun, mediaId))
    await world.settle()
    expect(hiddenIn((await opens(world, arjun, mediaId))?.bytes ?? file)).toEqual([])

    must(await deleteMedia(arjun, mediaId))
    await world.settle()
    expect(files()).toEqual([])
  })
})
