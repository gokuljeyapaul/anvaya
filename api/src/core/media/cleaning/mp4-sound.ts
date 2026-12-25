import { numberAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { applyRules, boxesIn } from './boxes'
import type { Box, Rules } from './boxes'
import type { Change } from './changes'
import { tablesIn } from './mp4-samples'

/** How it is packed, and which channel is which. Anything else is somebody's own, and hidden. */
const keep = (types: string): Rules => Object.fromEntries(types.split(' ').map((type) => [type, 'keep' as const]))
const SETTINGS_OF_SOUND = 'esds dOps dfLa alac pcmC dac3 dec3 damr chan chnl srat btrt'
const ABOUT_SOUND: Rules = {
  ...keep(SETTINGS_OF_SOUND),
  // Older QuickTime files put them one box deeper.
  wave: { open: keep(`${SETTINGS_OF_SOUND} frma mp4a enda`) },
}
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
  return boxesIn(bytes, start + 8, end).flatMap((entry) =>
    applyRules(bytes, boxesIn(bytes, insideSound(bytes, entry, isNewer), entry.end), ABOUT_SOUND),
  )
}

/** How many samples of sound every packet of AAC holds. */
export const SAMPLES_IN_A_PACKET = 1024
/** No packet of AAC may be bigger, for each channel. */
const MOST_BYTES = 768
/** By the number that stands for each. */
const RATES = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8000, 7350]
/** The most time a packet can last. */
const SLOWEST = 8000
/** The plain kinds of AAC, and the two that add to them. */
const KNOWN = [1, 2, 3, 4, 5, 29]
const [STREAM, DECODER, SETTINGS] = [3, 4, 5]
/** The kind of sound, in a decoder's description. */
const AAC = 0x40
/** What a decoder's description says before its settings. */
const [STREAM_HEADER, DECODER_HEADER] = [3, 13]

/** How a track of AAC is really played, from the settings a decoder goes by. */
export interface Played {
  /** How many samples a second. */
  rate: number
  /** A packet with more in it than this is several, and nobody can tell how many. */
  mostBytes: number
}

/** Null for other sound, and when the settings can be read in more than one way. */
export function playedAs(bytes: Bytes, track: Box): Played | null {
  const ways = tablesIn(bytes, track)
    .filter(({ type }) => type === 'stsd')
    .flatMap(({ start, end }) =>
      boxesIn(bytes, start + 8, end).map((entry) => entryAs(bytes, entry, numberAt(bytes, start, 1) > 0)),
    )
  return ways.length === 1 ? (ways[0] ?? null) : null
}

function entryAs(bytes: Bytes, entry: Box, isNewer: boolean): Played | null {
  if (entry.type !== 'mp4a') return null
  const boxes = boxesIn(bytes, insideSound(bytes, entry, isNewer), entry.end)
  const [box, another] = boxes.filter(({ type }) => type === 'esds')
  // Players don't agree on which of two they believe, or on those one box deeper.
  if (another || boxes.some(({ type }) => type === 'wave')) return null
  // Without any, nothing says how fast it is, so it is counted as the longest it can be.
  if (!box) return { rate: SLOWEST, mostBytes: MOST_BYTES }
  return settingsIn(bytes, box)
}

function settingsIn(bytes: Bytes, box: Box): Played | null {
  const stream = describedIn(bytes, box.start + 4, box.end, STREAM)
  const decoder = stream && describedIn(bytes, stream.start + STREAM_HEADER, stream.end, DECODER)
  // Players go by the kind it says, and find every frame of an MP3 in a packet by themselves.
  if (!decoder || numberAt(bytes, decoder.start, 1) !== AAC) return null
  const settings = describedIn(bytes, decoder.start + DECODER_HEADER, decoder.end, SETTINGS)
  if (!settings) return null
  const first = numberAt(bytes, settings.start, 2)
  const rate = RATES[(first >> 7) & 15]
  // Nobody's phone records with more than two, and saying so would only make room for more packets in one.
  const channels = (first >> 3) & 15
  const isPlain = KNOWN.includes(first >> 11) && (channels === 1 || channels === 2)
  return rate && isPlain ? { rate, mostBytes: MOST_BYTES * channels } : null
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
