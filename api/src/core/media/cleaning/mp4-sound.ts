import { numberAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { boxesIn, hide } from './boxes'
import type { Box } from './boxes'
import type { Change } from './changes'
import { tablesIn } from './mp4-samples'

/** Boxes that say who, where or on what. */
export const TELLING = ['udta', 'meta', 'uuid']
/** Older QuickTime versions say more about the sound before the boxes begin. */
const SOUND_BOXES = [28, 44, 64]

function insideSound(bytes: Bytes, entry: Box, isNewer: boolean): number {
  const from = SOUND_BOXES[isNewer ? 0 : numberAt(bytes, entry.start + 8, 2)]
  if (from === undefined || entry.start + from > entry.end) throw new Unclean()
  return entry.start + from
}

export function describeSound(bytes: Bytes, { start, end }: Box): Change[] {
  // In a newer description of an MP4, the same number means something else, and adds nothing.
  const isNewer = numberAt(bytes, start, 1) > 0
  return boxesIn(bytes, start + 8, end).flatMap((entry) => {
    return boxesIn(bytes, insideSound(bytes, entry, isNewer), entry.end)
      .filter(({ type }) => TELLING.includes(type))
      .flatMap(hide)
  })
}

/** How many samples of sound every packet of AAC holds. */
export const SAMPLES_IN_A_PACKET = 1024
/** By the number that stands for each. */
const RATES = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8000, 7350]
/** The plain kinds of AAC, and the two that add to them. */
const KNOWN = [1, 2, 3, 4, 5, 29]
const [STREAM, DECODER, SETTINGS] = [3, 4, 5]
/** What a decoder's description says before its settings. */
const [STREAM_HEADER, DECODER_HEADER] = [3, 13]

/** How many samples a second a track of AAC really has, from the settings a decoder goes by. Null for other sound. */
export function rateIn(bytes: Bytes, track: Box): number | null {
  const rates = tablesIn(bytes, track)
    .filter(({ type }) => type === 'stsd')
    .flatMap(({ start, end }) =>
      boxesIn(bytes, start + 8, end).map((entry) => rateOf(bytes, entry, numberAt(bytes, start, 1) > 0)),
    )
  return rates.length === 1 ? (rates[0] ?? null) : null
}

function rateOf(bytes: Bytes, entry: Box, isNewer: boolean): number | null {
  if (entry.type !== 'mp4a') return null
  const box = boxesIn(bytes, insideSound(bytes, entry, isNewer), entry.end).find(({ type }) => type === 'esds')
  // No player can begin without it. What the description says is all there is then.
  if (!box) return RATES.find((rate) => rate === numberAt(bytes, entry.start + 24, 2)) ?? null
  const stream = describedIn(bytes, box.start + 4, box.end, STREAM)
  const decoder = stream && describedIn(bytes, stream.start + STREAM_HEADER, stream.end, DECODER)
  const settings = decoder && describedIn(bytes, decoder.start + DECODER_HEADER, decoder.end, SETTINGS)
  if (!settings) return null
  const first = numberAt(bytes, settings.start, 2)
  return KNOWN.includes(first >> 11) ? (RATES[(first >> 7) & 15] ?? null) : null
}

/** One part of a description. Its size has seven bits a byte. */
function describedIn(bytes: Bytes, from: number, end: number, tag: number): { start: number; end: number } | null {
  if (from >= end || numberAt(bytes, from, 1) !== tag) return null
  let [at, size] = [from + 1, 0]
  for (let more = 0x80; more >= 0x80; at += 1) {
    more = numberAt(bytes, at, 1)
    size = size * 128 + (more & 0x7f)
  }
  return at + size <= end ? { start: at, end: at + size } : null
}
