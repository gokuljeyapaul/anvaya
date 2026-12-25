import { join, number, readNumber, readText } from './bytes'
import type { Bytes } from './bytes'
import { icc } from './icc'
import { exif, HIDDEN, XMP } from './hidden'
import type { Picture } from './pictures'

const part = (marker: number, ...data: (Uint8Array | string | number[])[]): Bytes => {
  const content = join(...data)
  return join([0xff, marker], number(content.length + 2, 2), content)
}
const [SCAN, END, EXIF, COMMENT] = [0xda, 0xd9, 0xe1, 0xfe]
/** A stuffed 0xFF, a restart marker and a stuffed 0xFF again: none of them ends the picture. */
const PIXELS = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0x00, 0x78]
const COLOURS = ['Adobe', 'ICC_PROFILE\0']

/**
 * A picture straight from a phone. It arrives in two passes, with a comment in between. `seen` is a mark among its
 * pixels, for whoever pretends to look at it.
 */
export function jpeg({ orientation = 6, littleEndian = false, seen = '' } = {}): Bytes {
  return join(
    [0xff, 0xd8],
    part(0xe0, 'JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]),
    part(EXIF, 'Exif\0\0', exif(orientation, littleEndian)),
    part(EXIF, 'http://ns.adobe.com/xap/1.0/\0', XMP),
    part(0xe2, 'ICC_PROFILE\0', [1, 1], icc()),
    part(0xe2, 'MPF\0', HIDDEN.extra),
    part(0xe7, HIDDEN.device),
    part(0xed, 'Photoshop 3.0\x008BIM\x04\x04\0\0', HIDDEN.author),
    part(0xee, 'Adobe', [0, 100, 0, 0, 0, 0, 1]),
    part(COMMENT, HIDDEN.comment),
    part(0xdb, [0, ...Array<number>(64).fill(1)]),
    part(0xc2, [8, 0, 8, 0, 8, 1, 1, 0x11, 0]),
    part(0xc4, [0, 1, ...Array<number>(15).fill(0), 0]),
    part(SCAN, [1, 1, 0, 0, 0, 0]),
    PIXELS,
    seen,
    part(COMMENT, HIDDEN.comment),
    part(SCAN, [1, 1, 0, 1, 63, 0]),
    PIXELS.toReversed().filter((byte) => byte !== 0xff && byte !== 0xd0),
    [0xff, END],
    HIDDEN.extra,
  )
}

interface Part {
  marker: number
  whole: Uint8Array
  data: Uint8Array
}

/** Reads a picture as a viewer would. Throws when it is not whole. */
export function readJpeg(file: Uint8Array): Picture {
  const { parts, end } = partsOf(file)
  const isApp = ({ marker }: Part) => marker >= 0xe0 && marker <= 0xef
  const start = ({ data }: Part) => readText(data.subarray(0, 12))
  return {
    pixels: join(...parts.filter((one) => !isApp(one) && one.marker !== COMMENT).map(({ whole }) => whole)),
    colours: COLOURS.filter((name) => parts.some((one) => isApp(one) && start(one).startsWith(name))),
    profile:
      parts.find((one) => one.marker === 0xe2 && start(one).startsWith('ICC_PROFILE'))?.data.subarray(14) ?? null,
    exif: parts.find((one) => one.marker === EXIF && start(one).startsWith('Exif'))?.data ?? null,
    words: parts.filter((one) => one.marker === COMMENT).map(() => 'comment'),
    rest: file.length - end,
  }
}

function partsOf(file: Uint8Array): { parts: Part[]; end: number } {
  if (readNumber(file, 0, 2) !== 0xffd8) throw new Error('Not a JPEG')
  const parts: Part[] = []
  let at = 2
  while (readNumber(file, at, 2) !== 0xff00 + END) {
    if (file[at] !== 0xff) throw new Error(`No marker at byte ${String(at)}`)
    const marker = readNumber(file, at + 1, 1)
    const told = at + 2 + readNumber(file, at + 2, 2)
    const end = marker === SCAN ? endOfScan(file, told) : told
    parts.push({ marker, whole: file.subarray(at, end), data: file.subarray(at + 4, told) })
    at = end
  }
  return { parts, end: at + 2 }
}

function endOfScan(file: Uint8Array, from: number): number {
  let at = from
  while (file[at] !== 0xff || file[at + 1] === 0 || (file[at + 1] ?? 0) >> 3 === 0xd0 >> 3) {
    if (at >= file.length) throw new Error('The picture stops too soon')
    at += 1
  }
  return at
}
