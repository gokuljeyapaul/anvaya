import { bytesOf, joined, keepOneMore, lettersOf, numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { factsWith, orientationIn } from './exif'

const PICTURE = ['VP8 ', 'VP8L', 'ANMF']
const KEPT = [...PICTURE, 'ALPH', 'ANIM', 'ICCP']
const [HAS_EXIF, HAS_XMP] = [0x08, 0x04]

/** Copies the chunks that make up the picture, and nothing else. */
export function cleanWebp(file: Bytes): Bytes {
  const kept: Bytes[] = []
  let promises: Bytes | null = null
  let orientation: number | null = null
  let hasPicture = false

  for (const { type, data } of chunksIn(file)) {
    if (type === 'VP8X') promises = Uint8Array.from(part(data, 0, 10))
    if (type === 'EXIF') orientation ??= orientationIn(data)
    if (KEPT.includes(type)) keepOneMore(kept, chunk(type, data))
    hasPicture ||= PICTURE.includes(type)
  }
  if (!hasPicture) throw new Unclean()
  if (promises) addPromises(kept, promises, orientation)
  const content = joined([lettersOf('WEBP'), ...kept])
  return joined([lettersOf('RIFF'), bytesOf(content.length, 4, true), content])
}

function* chunksIn(file: Bytes): Generator<{ type: string; data: Bytes }> {
  if (textAt(file, 0, 4) !== 'RIFF' || textAt(file, 8, 4) !== 'WEBP') throw new Unclean()
  const picture = part(file, 0, 8 + numberAt(file, 4, 4, true))
  for (let at = 12; at < picture.length;) {
    const size = numberAt(picture, at + 4, 4, true)
    yield { type: textAt(picture, at, 4), data: part(picture, at + 8, at + 8 + size) }
    at += 8 + size + (size % 2)
  }
}

/** The first chunk says which others there are, so it must be right about the ones we took out. */
function addPromises(kept: Bytes[], promises: Bytes, orientation: number | null): void {
  const others = (promises[0] ?? 0) & ~(HAS_EXIF | HAS_XMP)
  promises[0] = orientation === null ? others : others | HAS_EXIF
  kept.unshift(chunk('VP8X', promises))
  if (orientation !== null) kept.push(chunk('EXIF', factsWith(orientation)))
}

function chunk(type: string, data: Bytes): Bytes {
  return joined([lettersOf(type), bytesOf(data.length, 4, true), data, new Uint8Array(data.length % 2)])
}
