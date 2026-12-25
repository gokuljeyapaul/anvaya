import { join, number } from './bytes'
import type { Bytes } from './bytes'
import { box } from './mp4'
import { element, opened } from './webm'

/**
 * Recordings that play for much longer than they seem to. ffmpeg played every one of these for as long as it says here,
 * with real sound in the MP4s.
 */
export const TRICK_MINUTES = 45
const MINUTE_MS = 60_000

const opusHead = join('OpusHead', [1, 1], number(0, 2), number(48_000, 4, true), number(0, 2), [0])
const [AT_48_000, AT_8000] = [
  [0x47, 0x3b, 0x80, 0],
  [0x45, 0xfa, 0, 0],
]
interface Track {
  order: number
  codec: string
  rate: number[]
  more?: Bytes[]
}
const track = ({ order, codec, rate, more = [] }: Track) =>
  element(
    0xae,
    ...[element(0xd7, [order]), element(0x73c5, [order]), element(0x83, [2]), element(0x86, codec), ...more],
    element(0xe1, element(0xb5, rate), element(0x9f, [1]), element(0x6264, [16])),
  )
const opus = (order: number) => track({ order, codec: 'A_OPUS', rate: AT_48_000, more: [element(0x63a2, opusHead)] })

const webm = (tracks: Bytes[], blocks: Bytes[]) =>
  join(
    element(0x1a45dfa3, element(0x4282, 'webm'), element(0x4287, [4]), element(0x4285, [2])),
    opened(
      0x18538067,
      element(0x1549a966, element(0x2ad7b1, number(1_000_000, 3))),
      element(0x1654ae6b, ...tracks),
      element(0x1f43b675, element(0xe7, number(0, 4)), ...blocks),
    ),
  )

const TIME = 0
const block = (order: number[], ...sound: (number[] | Uint8Array)[]) =>
  element(0xa3, order, number(TIME, 2), [0x80], ...sound)

/** The number of a track may take two bytes, and then the sound begins one byte later. */
const longNumber = () => {
  const one = block([0x40, 1], [0x18, 0x01])
  return webm([opus(1)], Array<Bytes>((TRICK_MINUTES * MINUTE_MS) / 60).fill(one))
}

/** Plain sound, and beside it a silent track that says it is Opus. */
const anotherTrack = () => {
  const seconds = 15
  const one = block([0x81], [0x80], new Uint8Array(seconds * 8000 * 2 - 1))
  const plain = track({ order: 1, codec: 'A_PCM/INT/LIT', rate: AT_8000 })
  return webm([plain, opus(2)], Array<Bytes>((TRICK_MINUTES * 60) / seconds).fill(one))
}

/** AAC at 8,000 a second: 128 ms. */
const FRAME = [0x01, 0x40, 0x22, 0x80]
const FRAMES = Math.ceil((TRICK_MINUTES * MINUTE_MS) / 128)
const [AAC_AT_8000, AAC_AT_96_000, AAC_OF_SEVEN] = [
  [0x15, 0x88],
  [0x10, 0x08],
  [0x15, 0xb8],
]
/** What a decoder's description calls each kind of sound. */
const [AAC, MP3] = [0x40, 0x6b]
/** MP3 at 8,000 a second: 72 ms. */
const MP3_FRAME = [0xff, 0xe3, 0x18, 0xc4, ...Array<number>(68).fill(0)]
const part = (tag: number, ...content: (number[] | Uint8Array)[]) => {
  const all = join(...content)
  return join([tag, all.length], all)
}
const settings = (aac: number[], kind = AAC) =>
  box('esds', number(0, 4), part(3, [0, 1, 0], part(4, [kind, 0x15], new Uint8Array(11), part(5, aac)), part(6, [2])))

interface Mp4 {
  frames?: number
  frame?: number[]
  /** How many frames it calls one. */
  packed?: number
  about: Bytes[]
  /** As older QuickTime files describe sound. */
  old?: boolean
  edits?: Bytes[]
}
function mp4({ frames = FRAMES, frame = FRAME, packed = 1, about, old = false, edits = [] }: Mp4): Bytes {
  const samples = Math.ceil(frames / packed)
  const times = join(number(0, 4), number(0, 8))
  const start = box('ftyp', 'M4A ', number(512, 4), 'M4A ')
  const film = box('mdat', ...Array<number[]>(samples * packed).fill(frame))
  const rate = number((old ? 44_100 : 8000) * 65_536, 4)
  const sound = box(
    'mp4a',
    ...[number(1, 8), number(old ? 1 : 0, 2), number(0, 6), [0, 1, 0, 16], number(0, 4), rate],
    new Uint8Array(old ? 16 : 0),
    ...about,
  )
  const tables = box(
    'stbl',
    box('stsd', number(0, 4), number(1, 4), sound),
    box('stts', number(0, 4), number(1, 4), number(samples, 4), number(1024, 4)),
    box('stsc', number(0, 4), number(1, 4), number(1, 4), number(samples, 4), number(1, 4)),
    box('stsz', number(0, 4), number(frame.length * packed, 4), number(samples, 4)),
    box('stco', number(0, 4), number(1, 4), number(start.length + 8, 4)),
  )
  const long = number(samples * 1024, 4)
  const media = box(
    'mdia',
    box('mdhd', times, number(8000, 4), long, [0x55, 0xc4, 0, 0]),
    box('hdlr', number(0, 8), 'soun', number(0, 12), [0]),
    box('minf', tables),
  )
  const header = box('tkhd', times, number(1, 4), number(0, 4), long, new Uint8Array(60))
  const all = box('mvhd', times, number(8000, 4), long, new Uint8Array(76), number(2, 4))
  return join(start, film, box('moov', all, box('trak', header, ...edits, media)))
}

/** One minute, played again and again. */
function edited(): Bytes {
  const frames = Math.ceil(MINUTE_MS / 128)
  const again = join(number(frames * 1024, 4), number(0, 4), [0, 1, 0, 0])
  const list = box('elst', number(0, 4), number(TRICK_MINUTES, 4), ...Array<Bytes>(TRICK_MINUTES).fill(again))
  return mp4({ frames, about: [settings(AAC_AT_8000)], edits: [box('edts', list)] })
}

/** A moment of sound, with a box of somebody's own in the description of it. */
export const withABoxOfItsOwn = (words: string) =>
  mp4({ frames: 10, about: [settings(AAC_AT_8000), box('Xplc', words)] })

/** One packet of AAC is at most 768 bytes for each channel, and these quiet frames are 4 bytes each. */
export const packedAsOne = (packed: number) => mp4({ packed, about: [settings(AAC_AT_8000)] })

export const TRICKS = {
  'a WebM whose blocks write the number of their track in two bytes': ['audio/webm', longNumber],
  'a WebM with a second track of another kind': ['audio/webm', anotherTrack],
  'an MP4 that calls more frames one than AAC has room for': ['audio/mp4', () => packedAsOne(200)],
  // Players go by the kind, and find every frame of MP3 in a packet by themselves.
  'an MP4 with MP3 in it, and settings of AAC': [
    'audio/mp4',
    () => mp4({ frame: MP3_FRAME, frames: 37_500, packed: 10, about: [settings(AAC_AT_96_000, MP3)] }),
  ],
  'an MP4 that says it has seven channels, so that more frames fit in one': [
    'audio/mp4',
    () => mp4({ packed: 200, about: [settings(AAC_OF_SEVEN)] }),
  ],
  'an MP4 with settings twice': ['audio/mp4', () => mp4({ about: [settings(AAC_AT_96_000), settings(AAC_AT_8000)] })],
  'an MP4 with its settings one box deeper': [
    'audio/mp4',
    () => mp4({ old: true, about: [box('wave', settings(AAC_AT_8000))] }),
  ],
  'an MP4 that plays one minute again and again': ['audio/mp4', edited],
} as const satisfies Record<string, readonly ['audio/webm' | 'audio/mp4', () => Bytes]>

/** A voice whose index says so many small things that remembering them all would fill a Worker. */
export function manyPieces(pieces: number): Bytes {
  const run = box('trun', number(0, 4), number(1, 4))
  const one = box('traf', box('tfhd', number(0, 4), number(1, 4)), ...Array<Bytes>(99).fill(run))
  const piece = box('moof', ...Array<Bytes>(100).fill(one))
  const count = Math.ceil(pieces / 9900)
  return join(mp4({ frames: 10, about: [settings(AAC_AT_8000)] }), ...Array<Bytes>(count).fill(piece))
}
