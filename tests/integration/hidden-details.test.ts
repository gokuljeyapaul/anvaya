import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { join, number, same } from '../support/made/bytes'
import type { Bytes } from '../support/made/bytes'
import { hiddenIn, readExif } from '../support/made/hidden'
import { jpeg, readJpeg } from '../support/made/jpeg'
import { FILMED, mp4, readMp4 } from '../support/made/mp4'
import type { FilmOptions } from '../support/made/mp4'
import { PICTURES } from '../support/made/pictures'
import { png } from '../support/made/png'
import { readWebm, webm } from '../support/made/webm'
import { webp } from '../support/made/webp'
import { opens, seeMedia, sends } from '../support/media'
import type { Sending } from '../support/media'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const VIDEO = { kind: 'video', contentType: 'video/mp4' }

describe('hidden details', () => {
  let world: World
  let arjun: Call

  beforeEach(async () => {
    world = await createWorld()
    arjun = (await newPerson(world, 'Arjun')).call
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  /** What even its owner gets back. Nothing hidden may be left in it. */
  async function cleaned(file: Bytes, sending: Sending): Promise<Uint8Array> {
    const before = world.files.stored.size
    const mediaId = await sends(world, arjun, file, sending)
    const opened = await opens(world, arjun, mediaId)
    if (!opened) throw new Error(`Nothing to open: it is ${must(await seeMedia(arjun, mediaId)).status}`)
    expect(opened.contentType).toBe(sending.contentType)
    expect(hiddenIn(opened.bytes)).toEqual([])
    expect(world.files.stored.size).toBe(before + 1)
    return opened.bytes
  }

  describe.each(PICTURES)('in $contentType', ({ contentType, make, read }) => {
    it.each([true, false])(
      'are cut out, and the picture itself is untouched (little endian: %s)',
      async (littleEndian) => {
        const original = make({ orientation: 6, littleEndian })
        const before = read(original)
        const after = read(await cleaned(original, { contentType }))

        expect(same(after.pixels, before.pixels)).toBe(true)
        expect(after.colours).toEqual(before.colours)
        expect(after.rest).toBe(0)
        expect(after.words).toEqual([])
        expect(after.exif && readExif(after.exif)).toEqual({ orientation: 6, others: 0 })
      },
    )

    it('are cut out of a page as well', async () => {
      await cleaned(make(), { kind: 'page', contentType })
    })

    it('are not invented for a picture that has none', async () => {
      const once = await cleaned(make(), { contentType })
      const again = await cleaned(new Uint8Array(once), { contentType })
      expect(same(read(again).pixels, read(once).pixels)).toBe(true)
    })
  })

  const FILMS: [string, FilmOptions, Sending][] = [
    ['with its index last', {}, VIDEO],
    // Cutting from the front moves everything behind it, and the index must still lead there.
    ['with its index first', { index: 'first' }, VIDEO],
    ['with long addresses, index last', { long: true }, VIDEO],
    ['with long addresses, index first', { long: true, index: 'first' }, VIDEO],
    ['from an iPhone', { brand: 'qt  ' }, { ...VIDEO, contentType: 'video/quicktime' }],
  ]
  it.each(FILMS)('are cut out of a film %s, and it still plays the right way up', async (_what, options, sending) => {
    const film = readMp4(await cleaned(mp4(options), sending))
    expect(film.frames).toEqual(FILMED)
    expect(film.turned).toBe(true)
    expect(film.telling).toEqual([])
    expect(film.times.every((time) => time === 0)).toBe(true)
  })

  it.each(['first', 'last'] as const)('are cut out of a voice in the same kind of file, index %s', async (index) => {
    const voice = mp4({ brand: 'M4A ', tracks: ['soun'], index })
    const after = readMp4(await cleaned(voice, { kind: 'voice', contentType: 'audio/mp4' }))
    expect(after).toMatchObject({ frames: { soun: FILMED.soun }, telling: [] })
  })

  it.each([true, false])('are cut out of WebM, and it still plays (as a browser records it: %s)', async (live) => {
    const film = await cleaned(webm({ live }), { kind: 'video', contentType: 'video/webm' })
    expect(readWebm(film)).toEqual({ ...readWebm(webm({ live })), indexed: true })
  })

  // Action cameras and some phones write the place as a track of its own, beside the picture and the sound.
  it('never get out through a track that is neither picture nor sound', async () => {
    const mediaId = await sends(world, arjun, mp4({ tracks: ['vide', 'soun', 'meta'] }), VIDEO)
    const opened = await opens(world, arjun, mediaId)
    expect(opened ? hiddenIn(opened.bytes) : []).toEqual([])
    expect(must(await seeMedia(arjun, mediaId)).status).not.toBe('waiting')
    expect([...world.files.stored]).toHaveLength(opened ? 1 : 0)
  })

  const endsEarly = (file: Bytes, bytes: number) => file.slice(0, file.length - bytes)
  const REST = readJpeg(jpeg()).rest
  it.each([
    ['a JPEG that stops inside its facts', jpeg().slice(0, 60), { contentType: 'image/jpeg' }],
    ['a JPEG without an end', endsEarly(jpeg(), REST + 2), { contentType: 'image/jpeg' }],
    ['a JPEG with no picture in it', join([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' }],
    [
      'a JPEG with a part too short to be one',
      join([0xff, 0xd8, 0xff, 0xe1, 0, 0], jpeg()),
      { contentType: 'image/jpeg' },
    ],
    ['a PNG that stops in the middle', png().slice(0, 200), { contentType: 'image/png' }],
    [
      'a PNG with an endless part',
      join(png().slice(0, 33), number(0xffffffff, 4), 'tEXt'),
      { contentType: 'image/png' },
    ],
    ['a WebP that stops in the middle', webp().slice(0, 100), { contentType: 'image/webp' }],
    ['a WebP with an endless part', join(webp().slice(0, 34), number(0xffffffff, 4)), { contentType: 'image/webp' }],
    ['a film with no index', mp4().slice(0, 60), VIDEO],
    ['a film with a box of no size', join(mp4().slice(0, 20), number(1, 4), 'mdat', number(0, 8)), VIDEO],
    ['a film with a box larger than itself', join(mp4(), number(0x7fffffff, 4), 'udta'), VIDEO],
    ['WebM with nothing in it', webm().slice(0, 32), { kind: 'video', contentType: 'video/webm' }],
    ['WebM with a part larger than itself', endsEarly(webm(), 10), { kind: 'video', contentType: 'video/webm' }],
  ])('make us refuse what we cannot clean: %s', async (_what, file, sending) => {
    const mediaId = await sends(world, arjun, file, sending)
    expect(must(await seeMedia(arjun, mediaId))).toMatchObject({ status: 'refused', url: null, expiresAt: null })
    expect([...world.files.stored]).toEqual([])
  })
})
