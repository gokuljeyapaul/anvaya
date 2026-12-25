import { bytesOf, joined, keepOneMore, lettersOf, numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { factsWith, orientationIn } from './exif'

const START = '\x89PNG\r\n\x1a\n'
const PICTURE = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'acTL', 'fcTL', 'fdAT']
const COLOURS = ['gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'mDCV', 'cLLI', 'sBIT', 'bKGD', 'hIST', 'pHYs']
const KEPT = new Set([...PICTURE, ...COLOURS])

/** Copies the chunks that make up the picture, and nothing else. */
export function cleanPng(file: Bytes): Bytes {
  if (textAt(file, 0, 8) !== START || textAt(file, 12, 4) !== 'IHDR') throw new Unclean()
  const kept = [part(file, 0, 8)]
  let hasPicture = false
  let at = 8
  for (let type = ''; type !== 'IEND';) {
    const end = at + 12 + numberAt(file, at, 4)
    type = textAt(file, at + 4, 4)
    const clean = cleanChunk(type, part(file, at, end))
    if (clean) keepOneMore(kept, clean)
    hasPicture ||= type === 'IDAT'
    at = end
  }
  if (!hasPicture) throw new Unclean()
  return joined(kept)
}

/** Null for a chunk to leave out. */
function cleanChunk(type: string, whole: Bytes): Bytes | null {
  if (KEPT.has(type)) return whole
  if (type === 'eXIf') {
    const orientation = orientationIn(whole.subarray(8, whole.length - 4))
    return orientation === null ? null : chunk(type, factsWith(orientation))
  }
  // A capital first letter means the picture can't be shown without it, and we don't know what it is.
  if (!/^[a-z][A-Za-z]{3}$/.test(type)) throw new Unclean()
  return null
}

function chunk(type: string, data: Bytes): Bytes {
  const body = joined([lettersOf(type), data])
  return joined([bytesOf(data.length, 4), body, bytesOf(checksum(body), 4)])
}

/** The checksum every chunk ends with. Only ever used for the few bytes we write ourselves. */
function checksum(bytes: Bytes): number {
  let sum = 0xffffffff
  for (const byte of bytes) {
    sum ^= byte
    for (let bit = 0; bit < 8; bit += 1) sum = (sum >>> 1) ^ (sum & 1 ? 0xedb88320 : 0)
  }
  return (sum ^ 0xffffffff) >>> 0
}
