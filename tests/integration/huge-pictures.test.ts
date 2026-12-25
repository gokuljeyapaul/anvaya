import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { join, number, readText } from '../support/made/bytes'
import type { Bytes } from '../support/made/bytes'
import { jpeg } from '../support/made/jpeg'
import { png } from '../support/made/png'
import { webp } from '../support/made/webp'
import { seeMedia, sends } from '../support/media'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

type Size = [wide: number, high: number]
/** The biggest pictures phones really take, and the smallest that is too big. */
const FINE: Size[] = [
  [8064, 6048],
  [6048, 8064],
  [50_000, 1000],
]
const TOO_BIG: Size[] = [
  [7072, 7071],
  [16_000, 16_000],
  [1000, 50_001],
]

/** The same file with other bytes at one place, found by what comes before it. */
function patched(file: Bytes, before: string, skip: number, ...bytes: Uint8Array[]): Bytes {
  const at = readText(file).indexOf(before)
  if (at === -1) throw new Error(`No ${before} in it`)
  const made = file.slice()
  made.set(join(...bytes), at + before.length + skip)
  return made
}
const riff = (type: string, ...data: (Uint8Array | string | number[])[]) => {
  const content = join(...data)
  return join(type, number(content.length, 4, true), content, new Uint8Array(content.length % 2))
}
const webpOf = (...chunks: Uint8Array[]) => {
  const all = join(...chunks)
  return join('RIFF', number(all.length + 4, 4, true), 'WEBP', all)
}
const less = (value: number) => number(value - 1, 3, true)
const canvas = ([wide, high]: Size, flags = 0) => riff('VP8X', [flags, 0, 0, 0], less(wide), less(high))
/** As the picture itself says it, in 14 bits each. */
const lossy = ([wide, high]: Size) =>
  riff('VP8 ', [0x50, 0, 0, 0x9d, 0x01, 0x2a], number(wide, 2, true), number(high, 2, true), [1, 2, 3, 4])
const lossless = ([wide, high]: Size) =>
  riff('VP8L', [0x2f], number((wide - 1) | ((high - 1) << 14), 4, true), [1, 2, 3, 4, 5])
const frame = (size: Size, inside: Bytes) =>
  riff('ANMF', new Uint8Array(6), less(size[0]), less(size[1]), new Uint8Array(4), inside)
const SMALL: Size = [8, 8]

const MAKES: [string, string, (size: Size) => Bytes][] = [
  ['JPEG', 'image/jpeg', ([wide, high]) => patched(jpeg(), '\xff\xc2', 3, number(high, 2), number(wide, 2))],
  ['PNG', 'image/png', ([wide, high]) => patched(png(), 'IHDR', 0, number(wide, 4), number(high, 4))],
  ['WebP, by its canvas', 'image/webp', (size) => patched(webp(), 'VP8X', 8, less(size[0]), less(size[1]))],
  [
    'WebP, by a moving frame',
    'image/webp',
    (size) => webpOf(canvas(size, 2), riff('ANIM', new Uint8Array(6)), frame(size, lossy(SMALL))),
  ],
]
/** 14 bits hold no more than 16,383. */
const fits = ([wide, high]: Size) => wide < 16_384 && high < 16_384

/** Each pixel takes four bytes on the phone of whoever opens it, however small the file is. */
describe('a picture says how many pixels it has, and more than 50 million are refused', () => {
  let world: World
  let arjun: Call
  beforeEach(async () => {
    world = await createWorld()
    arjun = (await newPerson(world, 'Arjun')).call
  })
  const statusOf = async (file: Bytes, contentType: string) =>
    must(await seeMedia(arjun, await sends(world, arjun, file, { contentType }))).status

  it.each(MAKES)('%s', async (_what, contentType, make) => {
    for (const size of FINE) expect(await statusOf(make(size), contentType), String(size)).toBe('ready')
    for (const size of TOO_BIG) expect(await statusOf(make(size), contentType), String(size)).toBe('refused')
  })

  it.each([
    ['lossy', lossy],
    ['lossless', lossless],
  ])('WebP, by the %s picture itself, whatever is written around it', async (_what, picture) => {
    for (const size of FINE.filter(fits)) expect(await statusOf(webpOf(picture(size)), 'image/webp')).toBe('ready')
    for (const size of TOO_BIG.filter(fits)) {
      const liars = [
        webpOf(picture(size)),
        webpOf(canvas(SMALL), picture(size)),
        webpOf(canvas(SMALL, 2), riff('ANIM', new Uint8Array(6)), frame(SMALL, picture(size))),
        webpOf(canvas(SMALL, 2), riff('ANIM', new Uint8Array(6)), frame(size, picture(SMALL))),
      ]
      for (const [i, file] of liars.entries()) expect(await statusOf(file, 'image/webp'), String(i)).toBe('refused')
    }
  })

  // A height of nothing is given later, after somebody has begun to draw.
  it('a JPEG that does not say how high it is', async () => {
    expect(await statusOf(patched(jpeg(), '\xff\xc2', 3, number(0, 2)), 'image/jpeg')).toBe('refused')
  })

  it('a page as well', async () => {
    const [, , make] = MAKES[0] ?? []
    const page = make?.([16_000, 16_000]) ?? jpeg()
    const mediaId = await sends(world, arjun, page, { kind: 'page', contentType: 'image/jpeg' })
    expect(must(await seeMedia(arjun, mediaId)).status).toBe('refused')
  })
})
