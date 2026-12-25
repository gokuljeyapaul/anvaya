import { join, number, readText } from './bytes'
import type { Bytes } from './bytes'

/** Everything a phone hides in a file, all made up. The place is written as text and as numbers. */
export const HIDDEN = {
  place: '+13.0827+080.2707/',
  device: 'Paati-Phone 7',
  time: '2026:12:25 06:30:00',
  author: 'Kamala of Mylapore',
  comment: 'under the mango tree',
  thumbnail: 'a tiny copy of the picture',
  extra: 'a whole film stuck on the end',
} as const
export const LATITUDE = 130_827
export const LONGITUDE = 802_707
/** Seconds since 1904, as films count them. */
export const FILMED_AT = 0xe5a1b2c3
/** Nanoseconds since 2001, as WebM counts them. */
export const RECORDED_AT = 0x0a1b2c3d4e5f6071n

export const XMP = `<x:xmpmeta exif:GPSLatitude="${HIDDEN.place}" dc:creator="${HIDDEN.author}" tiff:Model="${HIDDEN.device}"/>`

/** The names of the hidden things still in a file. */
export function hiddenIn(file: Uint8Array): string[] {
  const contents = readText(file)
  const numbers = {
    latitude: [LATITUDE, 4],
    longitude: [LONGITUDE, 4],
    'filmed at': [FILMED_AT, 4],
    'recorded at': [RECORDED_AT, 8],
  } as const
  const written: [string, Bytes | string][] = [
    ...Object.entries(HIDDEN),
    ...Object.entries(numbers).flatMap(([name, [value, size]]): [string, Bytes][] => [
      [name, number(value, size)],
      [name, number(value, size, true)],
    ]),
  ]
  const found = written.filter(([, value]) => contents.includes(typeof value === 'string' ? value : readText(value)))
  return [...new Set(found.map(([name]) => name))]
}

interface Field {
  tag: number
  type: number
  count: number
  value: Bytes
}
const ORIENTATION = 0x0112
const GPS = 0x8825

/** What a camera writes about a picture: a small table of facts, another with the place, and a tiny copy. */
export function exif(orientation: number, littleEndian = false): Bytes {
  const n = (value: number, size: number) => number(value, size, littleEndian)
  const words = (tag: number, value: string): Field => ({
    tag,
    type: 2,
    count: value.length + 1,
    value: join(value, [0]),
  })
  const long = (tag: number, value: number): Field => ({ tag, type: 4, count: 1, value: n(value, 4) })
  const degrees = (tag: number, value: number): Field => ({
    tag,
    type: 5,
    count: 3,
    value: join(n(value, 4), n(10_000, 4), n(0, 4), n(1, 4), n(0, 4), n(1, 4)),
  })
  const table = (at: number, fields: Field[], next: number): Bytes => {
    let free = at + 2 + fields.length * 12 + 4
    const rows: Bytes[] = []
    const long: Bytes[] = []
    for (const { tag, type, count, value } of fields) {
      const fits = value.length <= 4
      rows.push(
        join(n(tag, 2), n(type, 2), n(count, 4), fits ? join(value, new Uint8Array(4 - value.length)) : n(free, 4)),
      )
      if (!fits) {
        long.push(value)
        free += value.length
      }
    }
    return join(n(fields.length, 2), ...rows, n(next, 4), ...long)
  }
  const facts = (gps: number, next: number) =>
    table(
      8,
      [
        words(0x010e, HIDDEN.comment),
        words(0x0110, HIDDEN.device),
        { tag: ORIENTATION, type: 3, count: 1, value: n(orientation, 2) },
        words(0x0132, HIDDEN.time),
        words(0x013b, HIDDEN.author),
        long(GPS, gps),
      ],
      next,
    )
  const gpsAt = 8 + facts(0, 0).length
  const place = table(gpsAt, [words(1, 'N'), degrees(2, LATITUDE), words(3, 'E'), degrees(4, LONGITUDE)], 0)
  const tinyAt = gpsAt + place.length
  const tiny = (at: number) => table(tinyAt, [long(0x0201, at), long(0x0202, HIDDEN.thumbnail.length)], 0)
  const tinyTable = tiny(tinyAt + tiny(0).length)
  return join(littleEndian ? 'II' : 'MM', n(42, 2), n(8, 4), facts(gpsAt, tinyAt), place, tinyTable, HIDDEN.thumbnail)
}

/** Which way up the picture is, and how many other facts are written beside it. */
export function readExif(data: Uint8Array): { orientation: number | null; others: number } {
  const start = readText(data).startsWith('Exif\0\0') ? 6 : 0
  const view = new DataView(Uint8Array.from(data.subarray(start)).buffer)
  const little = view.getUint16(0) === 0x4949
  const found = { orientation: null as number | null, others: 0 }
  for (let at = view.getUint32(4, little); at !== 0;) {
    const count = view.getUint16(at, little)
    for (let row = at + 2; row < at + 2 + count * 12; row += 12) {
      if (view.getUint16(row, little) === ORIENTATION) found.orientation = view.getUint16(row + 8, little)
      else found.others += 1
    }
    at = view.getUint32(at + 2 + count * 12, little)
  }
  return found
}
