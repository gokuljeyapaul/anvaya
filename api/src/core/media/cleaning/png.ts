import {
  bytesOf,
  checkPixels,
  joined,
  keepOneMore,
  lettersOf,
  numberAt,
  part,
  readAll,
  streamed,
  textAt,
  Unclean,
} from './bytes'
import type { Bytes } from './bytes'
import { factsWith, orientationIn } from './exif'
import { cleanIcc } from './icc'

const START = '\x89PNG\r\n\x1a\n'
const PICTURE = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'acTL', 'fcTL', 'fdAT']
const COLOURS = ['gAMA', 'cHRM', 'sRGB', 'cICP', 'mDCV', 'cLLI', 'sBIT', 'bKGD', 'hIST', 'pHYs']
/** No real colour profile comes close, and a few bytes can unpack into very many. */
const BIGGEST_PROFILE = 4 * 1024 * 1024
const KEPT = new Set([...PICTURE, ...COLOURS])

/** Copies the chunks that make up the picture, and nothing else. */
export async function cleanPng(file: Bytes): Promise<Bytes> {
  if (textAt(file, 0, 8) !== START || textAt(file, 12, 4) !== 'IHDR') throw new Unclean()
  checkPixels(numberAt(file, 16, 4), numberAt(file, 20, 4))
  const kept = [part(file, 0, 8)]
  let hasPicture = false
  let at = 8
  for (let type = ''; type !== 'IEND';) {
    const end = at + 12 + numberAt(file, at, 4)
    type = textAt(file, at + 4, 4)
    const clean = await cleanChunk(type, part(file, at, end))
    if (clean) keepOneMore(kept, clean)
    hasPicture ||= type === 'IDAT'
    at = end
  }
  if (!hasPicture) throw new Unclean()
  return joined(kept)
}

/** Null for a chunk to leave out. */
async function cleanChunk(type: string, whole: Bytes): Promise<Bytes | null> {
  if (KEPT.has(type)) return whole
  if (type === 'iCCP') return cleanProfile(whole.subarray(8, whole.length - 4))
  if (type === 'eXIf') {
    const orientation = orientationIn(whole.subarray(8, whole.length - 4))
    return orientation === null ? null : chunk(type, factsWith(orientation))
  }
  // A capital first letter means the picture can't be shown without it, and we don't know what it is.
  if (!/^[a-z][A-Za-z]{3}$/.test(type)) throw new Unclean()
  return null
}

/** A name, how it was packed, and the packed profile. */
async function cleanProfile(data: Bytes): Promise<Bytes | null> {
  const profile = await unpacked(data.subarray(data.indexOf(0) + 2))
  const clean = profile && cleanIcc(profile)
  if (!clean) return null
  const packed = await readAll(new Blob([clean]).stream().pipeThrough(new CompressionStream('deflate')))
  return chunk('iCCP', joined([lettersOf('-\0\0'), packed]))
}

/** Null when it isn't what it should be, or unpacks into too much. */
async function unpacked(data: Bytes): Promise<Bytes | null> {
  const pieces: Bytes[] = []
  let left = BIGGEST_PROFILE
  try {
    for await (const piece of streamed(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')))) {
      left -= piece.length
      if (left < 0) return null
      pieces.push(piece)
    }
  } catch {
    return null
  }
  return joined(pieces)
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
