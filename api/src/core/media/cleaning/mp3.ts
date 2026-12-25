import { bytesOf, joined, lettersOf, numberAt, textAt, Unclean, zerosFor } from './bytes'
import type { Bytes, Heard } from './bytes'
import type { Source } from './ebml'

/** An MP3 is one frame of sound after the other, and each begins by saying how it was made. */
const FRAME_HEADER = 4
const TITLES_HEADER = 10
const LAYER_3 = 1
/** By how it was made. The newest way packs twice as much into a frame. */
const NEWEST = 3
const RATES: Record<number, number[]> = {
  3: [44_100, 48_000, 32_000],
  2: [22_050, 24_000, 16_000],
  0: [11_025, 12_000, 8000],
}
/** Thousands of bits a second. */
const [NEW_BITS, OLD_BITS] = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
]
/** Titles, names and comments behind the sound, or only zeros. */
const AFTER = /^(?:TAG|APET|LYRI|\0\0\0)/

/** Hides the titles of an MP3 while it streams past, before the sound and behind it. Everything keeps its size. */
export async function* cleanMp3(source: Source, size: number, heard: Heard): AsyncGenerator<Bytes> {
  heard.ms = 0
  let frames = 0
  while (source.at() < size) {
    const left = size - source.at()
    const header = await source.take(Math.min(FRAME_HEADER, left))
    const start = textAt(header, 0, header.length)
    const frame = frameIn(header)
    if (frame) {
      frames += 1
      heard.ms += frame.ms
      yield header
      // A recorder that was cut off leaves the last one short.
      yield* source.pass(Math.min(frame.length, left) - FRAME_HEADER)
    } else if (start.startsWith('ID3') && frames === 0) {
      yield* hideTitles(source)
    } else {
      if (frames === 0 || (header.length === FRAME_HEADER && !AFTER.test(start))) throw new Unclean()
      yield* zerosFor(left)
      await source.skip(left - header.length)
    }
  }
  if (frames === 0) throw new Unclean()
}

/** The first of it has just been read. */
async function* hideTitles(source: Source): AsyncGenerator<Bytes> {
  const rest = await source.take(TITLES_HEADER - FRAME_HEADER)
  // Seven bits a byte. The same header may stand behind them once more.
  const titles = [2, 3, 4, 5].reduce((sum, i) => sum * 128 + (numberAt(rest, i, 1) & 0x7f), 0)
  const size = titles + ((numberAt(rest, 1, 1) & 0x10) > 0 ? TITLES_HEADER : 0)
  const written = [21, 14, 7, 0].map((bits) => (size >> bits) & 0x7f)
  yield joined([lettersOf('ID3\x04'), bytesOf(0, 2), Uint8Array.from(written)])
  await source.skip(size)
  yield* zerosFor(size)
}

/** Null when it isn't the start of a frame. */
function frameIn(header: Bytes): { length: number; ms: number } | null {
  if (header.length < FRAME_HEADER || numberAt(header, 0, 2) < 0xffe0) return null
  const [made, packed] = [numberAt(header, 1, 1), numberAt(header, 2, 1)]
  const isNew = ((made >> 3) & 3) === NEWEST
  const rate = RATES[(made >> 3) & 3]?.[(packed >> 2) & 3]
  const bits = (isNew ? NEW_BITS : OLD_BITS)[packed >> 4]
  if (((made >> 1) & 3) !== LAYER_3 || !rate || !bits) return null
  const samples = isNew ? 1152 : 576
  return { length: Math.floor((samples * bits * 125) / rate) + ((packed >> 1) & 1), ms: (samples * 1000) / rate }
}
