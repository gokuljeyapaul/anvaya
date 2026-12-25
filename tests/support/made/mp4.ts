import { join, number, readNumber, readText } from './bytes'
import type { Bytes } from './bytes'
import { FILMED_AT, HIDDEN, XMP } from './hidden'

/** One part of an MP4. */
export const box = (type: string, ...data: (Uint8Array | string | number[])[]): Bytes => {
  const content = join(...data)
  return join(number(content.length + 8, 4), type, content)
}
const CONTAINERS = ['moov', 'trak', 'mdia', 'minf', 'stbl']
/** Turned a quarter, as phones film. */
const TURNED = join(...[0, 0x10000, 0, -0x10000, 0, 0, 0, 0, 0x40000000].map((one) => number(one, 4)))
const FRAMES = { vide: 'moving pictures', soun: 'the sound of rain', meta: HIDDEN.place }
type Track = keyof typeof FRAMES

export interface FilmOptions {
  brand?: string
  /** Where the index is. Phones write it last, and cutting anything from one written first moves the film. */
  index?: 'first' | 'last'
  /** Long times and addresses, for big files. */
  long?: boolean
  tracks?: Track[]
  /** How long the file says it lasts, and how many of those it says make a second. */
  lasts?: readonly [length: number, aSecond: number]
}

export function mp4({
  brand = 'isom',
  index = 'last',
  long = false,
  tracks = ['vide', 'soun'],
  lasts: [length, aSecond] = [1000, 1000],
}: FilmOptions = {}): Bytes {
  const size = long ? 8 : 4
  const times = join([long ? 1 : 0, 0, 0, 0], number(FILMED_AT, size), number(FILMED_AT, size))
  const start = box('ftyp', brand, number(512, 4), brand)
  const track = (kind: Track, i: number, frameAt: number) =>
    box(
      'trak',
      box('tkhd', times, number(i + 1, 4), number(0, 4), number(1000, size), new Uint8Array(16), TURNED, number(0, 8)),
      box(
        'mdia',
        box('mdhd', times, number(1000, 4), number(1000, size), [0x55, 0xc4, 0, 0]),
        box('hdlr', number(0, 8), kind, number(0, 12), [0]),
        box(
          'minf',
          box(
            'stbl',
            box(
              'stsd',
              number(0, 4),
              number(1, 4),
              box(kind === 'vide' ? 'avc1' : 'mp4a', number(1, 8), new Uint8Array(kind === 'vide' ? 70 : 20)),
            ),
            box('stts', number(0, 4), number(1, 4), number(1, 4), number(1000, 4)),
            box('stsc', number(0, 4), number(1, 4), number(1, 4), number(1, 4), number(1, 4)),
            box('stsz', number(0, 4), number(0, 4), number(1, 4), number(FRAMES[kind].length, 4)),
            box(long ? 'co64' : 'stco', number(0, 4), number(1, 4), number(frameAt, size)),
          ),
        ),
      ),
      box('udta', box('name', HIDDEN.author)),
      box('meta', HIDDEN.comment),
    )
  const indexWith = (framesAt: number) => {
    let at = framesAt
    const all = tracks.map((kind, i) => {
      const made = track(kind, i, at)
      at += FRAMES[kind].length
      return made
    })
    return box(
      'moov',
      box('mvhd', times, number(aSecond, 4), number(length, size), new Uint8Array(76), number(tracks.length + 1, 4)),
      ...all,
      box(
        'udta',
        box('\xa9xyz', number(HIDDEN.place.length, 2), number(0x15c7, 2), HIDDEN.place),
        box('\xa9mod', HIDDEN.device),
      ),
      box('meta', number(0, 4), 'com.apple.quicktime.creationdate', HIDDEN.time),
    )
  }
  const film = box('mdat', ...tracks.map((kind) => FRAMES[kind]))
  const extra = box('uuid', new Uint8Array(16), XMP)
  if (index === 'last') return join(start, film, indexWith(start.length + 8), extra)
  const before = start.length + indexWith(0).length
  return join(start, indexWith(before + 8), film, extra)
}

export interface Film {
  /** What each track plays, found the way a player finds it. */
  frames: Record<string, string>
  /** Boxes that may say who, where or when. */
  telling: string[]
  /** Every time still written in it. */
  times: number[]
  turned: boolean
}

interface Box {
  type: string
  data: Uint8Array
}

export function readMp4(file: Uint8Array): Film {
  const boxes = boxesIn(file, 0, file.length)
  const all = (...types: string[]) => boxes.filter(({ type }) => types.includes(type)).map(({ data }) => data)
  const wide = (data: Uint8Array) => (data[0] === 1 ? 8 : 4)
  const kinds = all('hdlr').map((data) => readText(data.subarray(8, 12)))
  const sizes = all('stsz').map((data) => readNumber(data, 12, 4))
  const frames = boxes
    .filter(({ type }) => type === 'stco' || type === 'co64')
    .map(({ type, data }, i) => {
      const at = readNumber(data, 8, type === 'stco' ? 4 : 8)
      return [kinds[i] ?? '', readText(file.subarray(at, at + (sizes[i] ?? 0)))] as const
    })
  return {
    frames: Object.fromEntries(frames),
    telling: boxes.map(({ type }) => type).filter((type) => ['udta', 'meta', 'uuid'].includes(type)),
    times: all('mvhd', 'tkhd', 'mdhd').flatMap((data) => [
      readNumber(data, 4, wide(data)),
      readNumber(data, 4 + wide(data), wide(data)),
    ]),
    turned: all('tkhd').every((data) => readText(data).includes(readText(TURNED))),
  }
}

function boxesIn(file: Uint8Array, from: number, to: number): Box[] {
  const boxes: Box[] = []
  for (let at = from; at < to;) {
    const size = readNumber(file, at, 4)
    if (size < 8 || at + size > to) throw new Error(`A box at byte ${String(at)} has a wrong size`)
    const type = readText(file.subarray(at + 4, at + 8))
    boxes.push({ type, data: file.subarray(at + 8, at + size) })
    if (CONTAINERS.includes(type)) boxes.push(...boxesIn(file, at + 8, at + size))
    at += size
  }
  return boxes
}

export const FILMED = { vide: FRAMES.vide, soun: FRAMES.soun }
