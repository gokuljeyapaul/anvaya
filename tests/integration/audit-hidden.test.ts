import { beforeEach, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { join, number, readNumber } from '../support/made/bytes'
import type { Bytes } from '../support/made/bytes'
import { exif, HIDDEN, hiddenIn } from '../support/made/hidden'
import { mp4 } from '../support/made/mp4'
import { wav } from '../support/made/wav'
import { webm } from '../support/made/webm'
import { opens, sends, startMedia } from '../support/media'
import type { Sending } from '../support/media'
import { must } from '../support/people'
import { createStandInR2, filesInR2 } from '../support/r2'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Security audit. These pass while the hole is open: they describe what happens today. */

let world: World
let arjun: Call
beforeEach(async () => {
  world = await createWorld()
  arjun = (await newPerson(world, 'Arjun')).call
})
async function comesOut(file: Bytes, sending: Sending): Promise<Uint8Array> {
  const opened = await opens(world, arjun, await sends(world, arjun, file, sending))
  if (!opened) throw new Error('It was refused')
  return opened.bytes
}

it('TODAY: place, person and device stay in WebM and WAV voices', async () => {
  const spoken = await comesOut(webm({ sound: true }), { kind: 'voice', contentType: 'audio/webm' })
  expect(hiddenIn(spoken)).toEqual(expect.arrayContaining(['place', 'author', 'device']))
  const other = await comesOut(wav(1, HIDDEN.place), { kind: 'voice', contentType: 'audio/wav' })
  expect(hiddenIn(other)).toContain('place')
})

it('TODAY: a film can be sent as a voice', async () => {
  const film = webm({ sound: false })
  expect(await comesOut(film, { kind: 'voice', contentType: 'audio/webm' })).toEqual(new Uint8Array(film))
})

const riff = (type: string, ...data: (Uint8Array | string | number[])[]) => {
  const content = join(...data)
  return join(type, number(content.length, 4, true), content, new Uint8Array(content.length % 2))
}

it('TODAY: hidden details inside a frame of a moving WebP stay', async () => {
  const still = riff('VP8 ', [0x50, 0, 0, 0x9d, 0x01, 0x2a, 8, 0, 8, 0, 1, 2, 3, 4])
  const frame = riff('ANMF', new Uint8Array(16), still, riff('EXIF', exif(1)))
  const chunks = join(
    riff('VP8X', [2, 0, 0, 0], number(7, 3, true), number(7, 3, true)),
    riff('ANIM', [0, 0, 0, 0, 0, 0]),
    frame,
  )
  const file = join('RIFF', number(chunks.length + 4, 4, true), 'WEBP', chunks)
  expect(hiddenIn(await comesOut(file, { contentType: 'image/webp' }))).toEqual(
    expect.arrayContaining(['device', 'latitude', 'author']),
  )
})

it('TODAY: what lies between the frames of a film, and belongs to no track, stays', async () => {
  const extra = join(number(8 + HIDDEN.place.length, 4), 'mdat', HIDDEN.place)
  const file = join(mp4(), extra)
  expect(hiddenIn(await comesOut(file, { kind: 'video', contentType: 'video/mp4' }))).toEqual(['place'])
})

it('TODAY: a picture of a few hundred bytes may say that it is 3,600 million pixels big', async () => {
  const chunk = (type: string, ...data: (Uint8Array | string | number[])[]) => {
    const content = join(...data)
    return join(number(content.length, 4), type, content, [0, 0, 0, 0])
  }
  const start = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  const size = join(number(60_000, 4), number(60_000, 4), [8, 6, 0, 0, 0])
  const bomb = join(start, chunk('IHDR', size), chunk('IDAT', [1, 2, 3]), chunk('IEND'))
  const out = await comesOut(bomb, { contentType: 'image/png' })
  expect(readNumber(out, 16, 4) * readNumber(out, 20, 4)).toBe(3_600_000_000)
})

it('TODAY: a recording link takes a file of any size, and a file can be put back after it was deleted', async () => {
  const r2 = createStandInR2()
  const files = await filesInR2(r2)
  const type = { 'content-type': 'audio/webm', 'if-none-match': '*' }
  const { url } = await files.uploadLink({ path: 'a/b', contentType: 'audio/webm', bytes: null })
  expect(new URL(url).searchParams.get('X-Amz-SignedHeaders')).not.toContain('content-length')
  // 51 MB, though the most for a voice is 50.
  expect((await r2.phone('PUT', url, type, new Uint8Array(51 * 1024 * 1024))).status).toBe(200)
  const played = await files.playLink('a/b')
  await files.remove(['a/b'])
  expect((await r2.phone('PUT', url, type, new Uint8Array([6, 6, 6]))).status).toBe(200)
  // Whoever still holds the old link to play it now gets something nobody has looked at.
  expect(new Uint8Array(await (await r2.phone('GET', played.url)).arrayBuffer())).toEqual(new Uint8Array([6, 6, 6]))
})

it('TODAY: nobody counts how much one person sends', async () => {
  const most = 50 * 1024 * 1024
  for (let i = 0; i < 60; i += 1) {
    must(await startMedia(arjun, { kind: 'video', contentType: 'video/mp4', bytes: most }))
  }
})
