import { beforeEach, describe, expect, it } from 'vitest'
import { anvayaSettingsIn } from '../../api/src/anvaya-settings'
import type { Call } from '../../web/src/api/client'
import { newPerson, send } from '../support/circles'
import { allowsAi, talksToHelper } from '../support/helper'
import { daysPass } from '../support/housekeeping'
import { LINK_SECRET } from '../support/live'
import { WEBM } from '../support/made/voices'
import { deleteMedia, startMedia } from '../support/media'
import { arjunAsksAppa, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World, WorldOptions } from '../support/world'

const MB = 1024 * 1024
const NO_MORE_TODAY = { ok: false, error: 'too_many_files' }
const FULL = { ok: false, error: 'storage_full' }

describe('a recording', () => {
  it.each([
    ['nothing', undefined, 'invalid_request'],
    ['no bytes', 0, 'invalid_request'],
    ['half a byte', 1.5, 'invalid_request'],
    ['a word', '100', 'invalid_request'],
    ['more than a voice may have', 50 * MB + 1, 'file_too_big'],
  ])('is promised with its size, and refused when the phone says %s', async (_what, bytes, error) => {
    const world = await createWorld()
    const { arjun, linkUrl } = await arjunAsksAppa(world)
    const input = { contentType: 'audio/webm', bytes }
    expect(await send(arjun, 'startUpload', input)).toEqual({ ok: false, error })
    expect(await send(world.browser(linkUrl), 'startAnswerUpload', input)).toEqual({ ok: false, error })
  })

  it('can only be sent at that size, because the link says so', async () => {
    const world = await createWorld()
    const signed: unknown[] = []
    const uploadLink = world.files.uploadLink.bind(world.files)
    world.files.uploadLink = (file) => {
      signed.push(file.bytes)
      return uploadLink(file)
    }
    const { arjun, linkUrl } = await arjunAsksAppa(world)
    must(await arjun('startUpload', WEBM))
    must(await world.browser(linkUrl)('startAnswerUpload', WEBM))
    expect(signed).toEqual([WEBM.bytes, WEBM.bytes])
  })
})

describe('what one person sends', () => {
  let world: World
  let arjun: Call
  let appa: Call
  let cousin: Call

  const open = async (options: WorldOptions) => {
    world = await createWorld(options)
    const asked = await arjunAsksAppa(world)
    arjun = asked.arjun
    appa = world.browser(asked.linkUrl)
    cousin = (await newPerson(world, 'Kavya')).call
  }
  const picture = (call: Call, mb = 0.001) =>
    startMedia(call, { kind: 'picture', contentType: 'image/jpeg', bytes: Math.round(mb * MB) })

  it('is counted, with numbers that can be set', () => {
    const given = { LINK_SECRET, WEB_ORIGIN: 'https://anvaya.test' }
    expect(anvayaSettingsIn(given)).toMatchObject({
      mediaDailyFilesMax: 100,
      mediaDailyMbMax: 500,
      mediaTotalMbMax: 2048,
      mediaDailyClipsMax: 100,
    })
    const chosen = {
      MEDIA_DAILY_FILES_MAX: '7',
      MEDIA_DAILY_MB_MAX: '8',
      MEDIA_TOTAL_MB_MAX: '9',
      MEDIA_DAILY_CLIPS_MAX: '10',
    }
    expect(anvayaSettingsIn({ ...given, ...chosen })).toMatchObject({
      mediaDailyFilesMax: 7,
      mediaDailyMbMax: 8,
      mediaTotalMbMax: 9,
      mediaDailyClipsMax: 10,
    })
    for (const name of Object.keys(chosen)) {
      expect(() => anvayaSettingsIn({ ...given, [name]: '0' })).toThrow(name)
    }
  })

  describe('in a day', () => {
    beforeEach(() => open({ mediaDailyFilesMax: 3, mediaDailyMbMax: 1 }))

    it('is so many files, whichever way they are sent', async () => {
      const { mediaId } = must(await picture(arjun))
      must(await arjun('startUpload', WEBM))
      must(await picture(arjun))
      expect(await picture(arjun)).toEqual(NO_MORE_TODAY)
      expect(await arjun('startUpload', WEBM)).toEqual(NO_MORE_TODAY)
      // Deleting one makes no room for another today.
      must(await deleteMedia(arjun, mediaId))
      expect(await picture(arjun)).toEqual(NO_MORE_TODAY)

      must(await picture(cousin))
      await daysPass(world, 1.01)
      must(await picture(arjun))
    })

    it('is the same for somebody with a private link', async () => {
      for (let i = 0; i < 3; i += 1) must(await appa('startAnswerUpload', WEBM))
      expect(await appa('startAnswerUpload', WEBM)).toEqual(NO_MORE_TODAY)
      must(await arjun('startUpload', WEBM))
    })

    it('is so many MB', async () => {
      must(await picture(arjun, 0.6))
      expect(await picture(arjun, 0.6)).toEqual(NO_MORE_TODAY)
      must(await picture(arjun, 0.4))
      must(await picture(cousin, 0.6))
    })

    it('leaves nothing behind when it is refused', async () => {
      const files = async () => (await world.db.query('select 1 from media')).rows.length
      must(await picture(arjun, 0.9))
      const before = await files()
      for (let i = 0; i < 5; i += 1) await picture(arjun, 0.9)
      expect(await files()).toBe(before)
    })
  })

  describe('to the helper', () => {
    const talks = async (times: number) => {
      const talking = await talksToHelper(world, arjun)
      for (let i = 0; i < times; i += 1) await talking.says('Hmm')
    }

    it('has a count of its own, so that talking leaves room for pictures', async () => {
      await open({ mediaDailyFilesMax: 2, mediaDailyClipsMax: 3 })
      await allowsAi(arjun)
      await talks(3)
      for (let i = 0; i < 2; i += 1) must(await picture(arjun))
      expect(await picture(arjun)).toEqual(NO_MORE_TODAY)
    })

    // Or whoever tells every file to the helper could send as many as they like.
    it('is one more file after that', async () => {
      await open({ mediaDailyFilesMax: 2, mediaDailyClipsMax: 1 })
      await allowsAi(arjun)
      await talks(2)
      must(await picture(arjun))
      expect(await picture(arjun)).toEqual(NO_MORE_TODAY)
    })

    it('shares the MB of the day with everything else', async () => {
      await open({ mediaDailyMbMax: 1 })
      await allowsAi(arjun)
      await talks(1)
      expect(await picture(arjun, 1)).toEqual(NO_MORE_TODAY)
      must(await picture(arjun, 0.5))
    })
  })

  it('is so many MB in all, until something is deleted', async () => {
    await open({ mediaTotalMbMax: 1 })
    const { mediaId } = must(await picture(arjun, 0.6))
    await daysPass(world, 2)
    expect(await picture(arjun, 0.6)).toEqual(FULL)
    must(await picture(arjun, 0.3))
    must(await picture(cousin, 0.6))
    must(await deleteMedia(arjun, mediaId))
    must(await picture(arjun, 0.6))
  })
})
