import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newPerson, relativeIn, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { hiddenIn } from '../support/made/hidden'
import { jpeg } from '../support/made/jpeg'
import { png } from '../support/made/png'
import { join, text } from '../support/made/bytes'
import { deleteMedia, opens, seeMedia, sends, startMedia } from '../support/media'
import { arjunStartsACircle, must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }
const JPEG = { contentType: 'image/jpeg' }

describe('12. Media', () => {
  let world: World
  let arjun: Someone['call']
  let meera: Someone
  let stranger: Someone

  beforeEach(async () => {
    world = await createWorld({ mediaPictureMaxMb: 1 })
    const house = await arjunStartsACircle(world)
    arjun = house.arjun
    meera = await relativeIn(world, house.circle, 'Meera')
    stranger = await newPerson(world, 'Suresh')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('12.1 Only the kinds and sizes we allow are accepted, checked from the file itself and not its name.', async () => {
    const promise = { kind: 'picture', ...JPEG, bytes: 1000 }
    expect(await startMedia(arjun, { ...promise, contentType: 'image/svg+xml' })).toEqual({
      ok: false,
      error: 'file_type_refused',
    })
    expect(await startMedia(arjun, { ...promise, bytes: 1_100_000 })).toEqual({ ok: false, error: 'file_too_big' })

    const page = await sends(world, arjun, text('<html>not a picture</html>'), JPEG)
    const otherKind = await sends(world, arjun, png(), JPEG)
    const tooBig = await sends(world, arjun, join(jpeg(), new Uint8Array(1_100_000)), { ...JPEG, told: 1000 })
    for (const mediaId of [page, otherKind, tooBig]) {
      expect(must(await seeMedia(arjun, mediaId))).toMatchObject({ status: 'refused', url: null, expiresAt: null })
    }
    expect([...world.files.stored]).toEqual([])

    const good = await sends(world, arjun, jpeg(), JPEG)
    expect(must(await seeMedia(arjun, good))).toMatchObject({ id: good, kind: 'picture', ...JPEG, status: 'ready' })
  })

  it('12.2 A file can be opened only by someone who can see the thing it belongs to, through an address that soon expires.', async () => {
    const pictureId = await sends(world, arjun, jpeg(), JPEG)
    expect(await seeMedia(meera.call, pictureId)).toEqual(HIDDEN)

    must(await updateProfile(arjun, { name: 'Arjun', language: 'en-IN', city: null, timeZone: null, pictureId }))
    expect(await opens(world, meera.call, pictureId)).not.toBeNull()
    expect(await seeMedia(stranger.call, pictureId)).toEqual(HIDDEN)
    expect(await seeMedia(world.browser(), pictureId)).toEqual({ ok: false, error: 'sign_in_required' })

    const { expiresAt } = must(await seeMedia(meera.call, pictureId))
    const minutes = (Date.parse(expiresAt ?? '') - Date.now()) / 60_000
    expect(minutes).toBeGreaterThan(1)
    expect(minutes).toBeLessThanOrEqual(60)
  })

  it('12.3 The place a picture was taken, and other hidden details, are never shown to anyone else.', async () => {
    expect(hiddenIn(jpeg())).toContain('latitude')
    const pictureId = await sends(world, arjun, jpeg(), JPEG)
    must(await updateProfile(arjun, { name: 'Arjun', language: 'en-IN', city: null, timeZone: null, pictureId }))

    const opened = await opens(world, meera.call, pictureId)
    expect(opened?.contentType).toBe('image/jpeg')
    expect(hiddenIn(opened?.bytes ?? jpeg())).toEqual([])
    // The untouched one is gone, not just hidden.
    expect([...world.files.stored]).toHaveLength(1)
  })

  it('12.4 Deleting something deletes its files.', async () => {
    const pictureId = await sends(world, arjun, jpeg(), JPEG)
    const url = must(await seeMedia(arjun, pictureId)).url ?? ''
    expect(await deleteMedia(meera.call, pictureId)).toEqual(HIDDEN)
    expect(await world.files.open(url)).not.toBeNull()

    must(await deleteMedia(arjun, pictureId))
    await world.settle()
    expect(await world.files.open(url)).toBeNull()
    expect([...world.files.stored]).toEqual([])
    expect(await seeMedia(arjun, pictureId)).toEqual(HIDDEN)
  })
})
