import { join, number, readNumber, readText } from './bytes'
import type { Bytes } from './bytes'
import { icc } from './icc'
import { exif, HIDDEN, XMP } from './hidden'
import type { Picture } from './pictures'

const [HAS_COLOURS, HAS_EXIF, HAS_XMP] = [0x20, 0x08, 0x04]
const chunk = (type: string, ...data: (Uint8Array | string | number[])[]): Bytes => {
  const content = join(...data)
  return join(type, number(content.length, 4, true), content, content.length % 2 === 1 ? [0] : [])
}

export function webp({ orientation = 6, littleEndian = false } = {}): Bytes {
  const chunks = join(
    chunk('VP8X', [HAS_COLOURS | HAS_EXIF | HAS_XMP, 0, 0, 0], number(7, 3, true), number(7, 3, true)),
    chunk('ICCP', icc()),
    // An odd length, so a spare byte follows it.
    chunk('VP8 ', [0x50, 0, 0, 0x9d, 0x01, 0x2a, 8, 0, 8, 0, 1, 2, 3, 4, 5]),
    chunk('EXIF', exif(orientation, littleEndian)),
    chunk('XMP ', XMP),
  )
  return join('RIFF', number(chunks.length + 4, 4, true), 'WEBP', chunks, HIDDEN.extra)
}

/** Throws when it is not whole, or promises something that is gone. */
export function readWebp(file: Uint8Array): Picture {
  if (!/^RIFF....WEBP/s.test(readText(file.subarray(0, 12)))) throw new Error('Not a WebP')
  const end = 8 + readNumber(file, 4, 4, true)
  const chunks = chunksOf(file, end)
  const promised = chunks.get('VP8X')?.[0] ?? 0
  for (const [name, bit] of PROMISES) {
    if (chunks.has(name) !== (promised & bit) > 0) throw new Error(`Wrong about having ${name}`)
  }
  const part = (name: string) => chunks.get(name) ?? null
  return {
    pixels: part('VP8 ') ?? new Uint8Array(),
    colours: chunks.has('ICCP') ? ['ICCP'] : [],
    profile: part('ICCP'),
    exif: part('EXIF'),
    words: chunks.has('XMP ') ? ['XMP '] : [],
    rest: file.length - end,
  }
}

const PROMISES = [
  ['ICCP', HAS_COLOURS],
  ['EXIF', HAS_EXIF],
  ['XMP ', HAS_XMP],
] as const

function chunksOf(file: Uint8Array, end: number): Map<string, Uint8Array> {
  const chunks = new Map<string, Uint8Array>()
  for (let at = 12; at < end;) {
    const size = readNumber(file, at + 4, 4, true)
    if (at + 8 + size > file.length) throw new Error('A chunk stops too soon')
    chunks.set(readText(file.subarray(at, at + 4)), file.subarray(at + 8, at + 8 + size))
    at += 8 + size + (size % 2)
  }
  return chunks
}
