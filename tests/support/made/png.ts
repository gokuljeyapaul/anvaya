import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { join, number, readNumber, readText, text } from './bytes'
import type { Bytes } from './bytes'
import { icc } from './icc'
import { exif, HIDDEN, XMP } from './hidden'
import type { Picture } from './pictures'

const START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const WORDS = ['tEXt', 'zTXt', 'iTXt', 'tIME']
const COLOURS = ['gAMA', 'iCCP', 'pHYs']
const chunk = (type: string, ...data: (Uint8Array | string | number[])[]): Bytes => {
  const content = join(...data)
  return join(number(content.length, 4), type, content, number(crc32(join(type, content)), 4))
}

export function png({ orientation = 6, littleEndian = false } = {}): Bytes {
  const pixels = deflateSync(Uint8Array.from([0, 10, 20, 30, 0, 40, 50, 60]))
  return join(
    START,
    chunk('IHDR', number(1, 4), number(2, 4), [8, 2, 0, 0, 0]),
    chunk('gAMA', number(45455, 4)),
    chunk('iCCP', `${HIDDEN.author}\0`, [0], deflateSync(icc())),
    chunk('pHYs', number(2835, 4), number(2835, 4), [1]),
    chunk('tIME', number(2026, 2), [12, 25, 6, 30, 0]),
    chunk('eXIf', exif(orientation, littleEndian)),
    chunk('tEXt', 'Author\0', HIDDEN.author),
    chunk('iTXt', 'XML:com.adobe.xmp\0\0\0\0\0', XMP),
    chunk('zTXt', 'Comment\0\0', deflateSync(text(HIDDEN.comment))),
    chunk('IDAT', pixels.subarray(0, 5)),
    chunk('IDAT', pixels.subarray(5)),
    chunk('tEXt', 'Software\0', HIDDEN.device),
    chunk('IEND'),
    HIDDEN.extra,
  )
}

/** Throws when it is not whole. */
export function readPng(file: Uint8Array): Picture {
  if (!START.every((byte, i) => file[i] === byte)) throw new Error('Not a PNG')
  const pixels: Uint8Array[] = []
  const colours: string[] = []
  const words: string[] = []
  let facts: Uint8Array | null = null
  let profile: Uint8Array | null = null
  let at = START.length
  for (let type = ''; type !== 'IEND';) {
    const length = readNumber(file, at, 4)
    const body = file.subarray(at + 4, at + 8 + length)
    if (readNumber(file, at + 8 + length, 4) !== crc32(body)) throw new Error('A chunk is damaged')
    type = readText(body.subarray(0, 4))
    if (type === 'iCCP') profile = inflateSync(body.subarray(body.indexOf(0, 4) + 2))
    if (type === 'eXIf') facts = body.subarray(4)
    else if (WORDS.includes(type)) words.push(type)
    else if (COLOURS.includes(type)) colours.push(type)
    else pixels.push(body)
    at += 12 + length
  }
  return { pixels: join(...pixels), colours, profile, exif: facts, words, rest: file.length - at }
}
