import { bytesOf, checkPixels, joined, keepOneMore, lettersOf, numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { factsWith, orientationIn } from './exif'
import { cleanIcc } from './icc'

const PICTURE = ['VP8 ', 'VP8L', 'ANMF']
/** What one picture is made of, by itself or as a frame of a moving one. */
const STILL = ['ALPH', 'VP8 ', 'VP8L']
/** Where to draw a frame, how big it is, and for how long. */
const FRAME_HEADER = 16
const [HAS_COLOURS, HAS_EXIF, HAS_XMP] = [0x20, 0x08, 0x04]

/** Copies the chunks that make up the picture, and nothing else. */
export function cleanWebp(file: Bytes): Bytes {
  const kept: Bytes[] = []
  const chunks = [...chunksIn(file)]
  const first = (wanted: string) => chunks.find(({ type }) => type === wanted)?.data
  for (const { type, data } of chunks) {
    if (type === 'ANIM') keepOneMore(kept, chunk(type, part(data, 0, 6)))
    if (type === 'ANMF') keepOneMore(kept, chunk(type, cleanFrame(data)))
    if (STILL.includes(type)) keepOneMore(kept, cleanStill(type, data))
  }
  if (!chunks.some(({ type }) => PICTURE.includes(type))) throw new Unclean()
  const [promises, facts, colours] = [first('VP8X'), first('EXIF'), first('ICCP')]
  if (promises) {
    addPromises(kept, Uint8Array.from(part(promises, 0, 10)), {
      orientation: facts ? orientationIn(facts) : null,
      profile: colours ? cleanIcc(colours) : null,
    })
  }
  const content = joined([lettersOf('WEBP'), ...kept])
  return joined([lettersOf('RIFF'), bytesOf(content.length, 4, true), content])
}

function* chunksIn(file: Bytes): Generator<{ type: string; data: Bytes }> {
  if (textAt(file, 0, 4) !== 'RIFF' || textAt(file, 8, 4) !== 'WEBP') throw new Unclean()
  yield* chunksFrom(part(file, 0, 8 + numberAt(file, 4, 4, true)), 12)
}

function* chunksFrom(bytes: Bytes, from: number): Generator<{ type: string; data: Bytes }> {
  for (let at = from; at < bytes.length;) {
    const size = numberAt(bytes, at + 4, 4, true)
    yield { type: textAt(bytes, at, 4), data: part(bytes, at + 8, at + 8 + size) }
    at += 8 + size + (size % 2)
  }
}

function cleanFrame(data: Bytes): Bytes {
  checkPixels(numberAt(data, 6, 3, true) + 1, numberAt(data, 9, 3, true) + 1)
  const stills = [...chunksFrom(data, FRAME_HEADER)].filter(({ type }) => STILL.includes(type))
  if (stills.length === 0) throw new Unclean()
  return joined([part(data, 0, FRAME_HEADER), ...stills.map(({ type, data: still }) => cleanStill(type, still))])
}

/** The picture itself also says how big it is, in 14 bits each. */
function cleanStill(type: string, data: Bytes): Bytes {
  if (type === 'VP8 ') checkPixels(numberAt(data, 6, 2, true) & 0x3fff, numberAt(data, 8, 2, true) & 0x3fff)
  if (type === 'VP8L') {
    const size = numberAt(data, 1, 4, true)
    checkPixels((size & 0x3fff) + 1, ((size >>> 14) & 0x3fff) + 1)
  }
  return chunk(type, data)
}

/** The first chunk says which others there are, so it must be right about the ones we took out. */
function addPromises(
  kept: Bytes[],
  promises: Bytes,
  { orientation, profile }: { orientation: number | null; profile: Bytes | null },
): void {
  checkPixels(numberAt(promises, 4, 3, true) + 1, numberAt(promises, 7, 3, true) + 1)
  const others = (promises[0] ?? 0) & ~(HAS_COLOURS | HAS_EXIF | HAS_XMP)
  promises[0] = others | (orientation === null ? 0 : HAS_EXIF) | (profile ? HAS_COLOURS : 0)
  kept.unshift(chunk('VP8X', promises), ...(profile ? [chunk('ICCP', profile)] : []))
  if (orientation !== null) kept.push(chunk('EXIF', factsWith(orientation)))
}

function chunk(type: string, data: Bytes): Bytes {
  return joined([lettersOf(type), bytesOf(data.length, 4, true), data, new Uint8Array(data.length % 2)])
}
