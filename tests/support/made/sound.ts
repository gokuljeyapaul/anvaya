import { join, number, readNumber, readText } from './bytes'
import type { Bytes } from './bytes'
import { HIDDEN } from './hidden'
import { box } from './mp4'
import { element, opened } from './webm'

/**
 * Sound as phones make it, in the frames a decoder plays. How long it lasts is how many frames there are, whatever the
 * file says about itself.
 */
const MINUTE_MS = 60_000
/** Opus: 60 ms of quiet in two bytes. */
const OPUS = [0x18, 0x01]
const OPUS_MS = 60
/** MP3 at 8 kbit/s and 8,000 a second: 72 ms in 72 bytes. */
const MP3 = join([0xff, 0xe3, 0x18, 0xc4], new Uint8Array(68))
const MP3_MS = 72
/** AAC at 8,000 a second: 128 ms. */
const AAC = [0x01, 0x40, 0x22, 0x80]
const AAC_MS = 128

export interface Spoken {
  minutes?: number
  /** Says of itself that it lasts a moment. */
  lies?: boolean
}
const framesIn = ({ minutes = 0.01 }: Spoken, each: number) => Math.ceil((minutes * MINUTE_MS) / each)
const opusHead = (more: Uint8Array | string = '') =>
  join('OpusHead', [1, 1], number(0, 2), number(48_000, 4, true), number(0, 2), [0], more)

function webm(spoken: Spoken): Bytes {
  const clusters: Bytes[] = []
  const frames = framesIn(spoken, OPUS_MS)
  // Half a minute each, as far as a frame can say its own time.
  for (let from = 0; from < frames; from += 500) {
    const blocks = Array.from({ length: Math.min(500, frames - from) }, (_, i) =>
      element(0xa3, [0x81], number(spoken.lies ? 0 : i * OPUS_MS, 2), [0x80], OPUS),
    )
    clusters.push(element(0x1f43b675, element(0xe7, number(spoken.lies ? 0 : from * OPUS_MS, 4)), ...blocks))
  }
  const said = spoken.lies ? [element(0x4489, [0x3f, 0x80, 0, 0])] : []
  const audio = element(0xe1, element(0xb5, [0x47, 0x3b, 0x80, 0]), element(0x9f, [1]))
  const track = element(
    0xae,
    ...[element(0xd7, [1]), element(0x73c5, [1]), element(0x83, [2]), element(0x86, 'A_OPUS')],
    element(0x63a2, opusHead(HIDDEN.device)),
    audio,
  )
  const tag = element(0x67c8, element(0x45a3, 'LOCATION'), element(0x4487, HIDDEN.place))
  return join(
    element(0x1a45dfa3, element(0x4282, 'webm'), element(0x4287, [4]), element(0x4285, [2])),
    opened(
      0x18538067,
      element(0x1549a966, element(0x2ad7b1, number(1_000_000, 3)), element(0x7ba9, HIDDEN.comment), ...said),
      element(0x1654ae6b, track),
      element(0x1254c367, element(0x7373, tag)),
      ...clusters,
    ),
  )
}

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let sum = i << 24
  for (let bit = 0; bit < 8; bit += 1) sum = (sum << 1) ^ (sum & 0x80000000 ? 0x04c11db7 : 0)
  return sum
})
function checksum(bytes: Uint8Array): number {
  let sum = 0
  for (const byte of bytes) sum = ((sum << 8) ^ (CRC[((sum >>> 24) ^ byte) & 255] ?? 0)) >>> 0
  return sum
}

/** One page of an Ogg, with packets shorter than 255 bytes. */
export function oggPage(packets: Uint8Array[], { kind = 0, at = 0, order = 0 } = {}): Bytes {
  const before = join('OggS', [0, kind], number(at, 8, true), number(7, 4, true), number(order, 4, true))
  const rest = join([packets.length, ...packets.map(({ length }) => length)], ...packets)
  return join(before, number(checksum(join(before, number(0, 4), rest)), 4, true), rest)
}

function ogg(spoken: Spoken): Bytes {
  const written = (words: string) => join(number(words.length, 4, true), words)
  const tags = join(
    'OpusTags',
    written(HIDDEN.device),
    number(2, 4, true),
    written(`LOCATION=${HIDDEN.place}`),
    written(`ARTIST=${HIDDEN.author}`),
  )
  const pages = [oggPage([opusHead()], { kind: 2 }), oggPage([tags], { order: 1 })]
  const frames = framesIn(spoken, OPUS_MS)
  for (let from = 0; from < frames; from += 200) {
    const some = Math.min(200, frames - from)
    const isLast = from + some === frames
    pages.push(
      oggPage(Array<Bytes>(some).fill(join(OPUS)), {
        kind: isLast ? 4 : 0,
        // It counts 48,000 a second, whatever was recorded.
        at: spoken.lies ? 48 : (from + some) * OPUS_MS * 48,
        order: pages.length,
      }),
    )
  }
  return join(...pages)
}

function mp3(spoken: Spoken): Bytes {
  const frame = (name: string, words: string) => join(name, number(words.length + 1, 4), [0, 0, 0], words)
  const length = spoken.lies ? frame('TLEN', '1000') : ''
  const notes = join(frame('TPE1', HIDDEN.author), frame('TXXX', HIDDEN.place), frame('TENC', HIDDEN.device), length)
  const size = [21, 14, 7, 0].map((bits) => (notes.length >> bits) & 127)
  const first = MP3.slice()
  const frames = framesIn(spoken, MP3_MS)
  return join(
    'ID3',
    [4, 0, 0, ...size],
    notes,
    first,
    ...Array<Bytes>(frames - 1).fill(MP3),
    // The older list of titles, at the very end.
    join('TAG', HIDDEN.comment.padEnd(125, '\0')),
  )
}

const WAV_A_SECOND = 8000
function wav(spoken: Spoken): Bytes {
  const note = join('INFOIART', number(HIDDEN.author.length, 4, true), HIDDEN.author)
  const list = join(note, new Uint8Array(note.length % 2))
  const made = join(HIDDEN.place, new Uint8Array(HIDDEN.place.length % 2))
  const place = join('LIST', number(list.length, 4, true), list, 'bext', number(made.length, 4, true), made)
  const sound = new Uint8Array(Math.ceil((spoken.minutes ?? 0.01) * 60 * WAV_A_SECOND)).fill(128)
  const body = join(
    'WAVEfmt ',
    number(16, 4, true),
    [1, 0, 1, 0],
    number(WAV_A_SECOND, 4, true),
    // How many bytes go by in a second.
    number(spoken.lies ? 0x7fffffff : WAV_A_SECOND, 4, true),
    [1, 0, 8, 0],
    place,
    'data',
    number(sound.length, 4, true),
    sound,
  )
  return join('RIFF', number(body.length, 4, true), body)
}

function m4a(spoken: Spoken): Bytes {
  const frames = framesIn(spoken, AAC_MS)
  const long = spoken.lies ? 1 : frames * 1024
  const times = join(number(0, 4), number(0, 8))
  const start = box('ftyp', 'M4A ', number(512, 4), 'M4A ')
  const film = box('mdat', ...Array<number[]>(frames).fill(AAC))
  const sound = box('mp4a', number(1, 8), number(0, 8), [0, 1, 0, 16], number(0, 4), number(8000 * 65_536, 4))
  const tables = box(
    'stbl',
    box('stsd', number(0, 4), number(1, 4), sound),
    box('stts', number(0, 4), number(1, 4), number(frames, 4), number(spoken.lies ? 0 : 1024, 4)),
    box('stsc', number(0, 4), number(1, 4), number(1, 4), number(frames, 4), number(1, 4)),
    box('stsz', number(0, 4), number(AAC.length, 4), number(frames, 4)),
    box('stco', number(0, 4), number(1, 4), number(start.length + 8, 4)),
  )
  const media = box(
    'mdia',
    box('mdhd', times, number(8000, 4), number(long, 4), [0x55, 0xc4, 0, 0]),
    box('hdlr', number(0, 8), 'soun', number(0, 12), [0]),
    box('minf', tables),
  )
  const track = box('trak', box('tkhd', times, number(1, 4), number(0, 4), number(long, 4), new Uint8Array(60)), media)
  const all = box('mvhd', times, number(8000, 4), number(long, 4), new Uint8Array(76), number(2, 4))
  return join(start, film, box('moov', all, track, box('udta', box('\xa9xyz', HIDDEN.place))))
}

/** A voice of every kind a phone makes, as long as a test wants, with everything hidden in it that can be. */
export const SPOKEN = { 'audio/webm': webm, 'audio/ogg': ogg, 'audio/mpeg': mp3, 'audio/wav': wav, 'audio/mp4': m4a }
export type SoundType = keyof typeof SPOKEN
export const SOUND_TYPES = Object.keys(SPOKEN) as SoundType[]

/** Only the sound in a voice made here, found the way a player finds it. Throws when it is not whole. */
export function soundIn(contentType: SoundType, file: Uint8Array): string {
  const all = readText(file)
  if (contentType === 'audio/ogg') return packetsIn(file).slice(2).join('')
  // Every frame is the same, so counting them says it all.
  const [frame] = { 'audio/webm': ['\x18\x01'], 'audio/mpeg': [readText(MP3)], 'audio/mp4': ['\x01\x40\x22\x80'] }[
    contentType as string
  ] ?? ['']
  if (frame !== undefined && frame !== '') return frame.repeat(all.split(frame).length - 1)
  const at = all.indexOf('data')
  return all.slice(at + 8, at + 8 + readNumber(file, at + 4, 4, true))
}

/** Every packet of an Ogg. A page whose checksum is wrong is skipped by players, so here it is an error. */
export function packetsIn(file: Uint8Array): string[] {
  const packets: string[] = []
  let open = ''
  for (let at = 0; at < file.length;) {
    if (readText(file.subarray(at, at + 4)) !== 'OggS') throw new Error(`No page at byte ${String(at)}`)
    const count = readNumber(file, at + 26, 1)
    let from = at + 27 + count
    for (const size of file.subarray(at + 27, at + 27 + count)) {
      open += readText(file.subarray(from, from + size))
      from += size
      if (size === 255) continue
      packets.push(open)
      open = ''
    }
    const page = Uint8Array.from(file.subarray(at, from))
    page.fill(0, 22, 26)
    if (checksum(page) !== readNumber(file, at + 22, 4, true)) throw new Error('A page is damaged')
    at = from
  }
  return packets
}
