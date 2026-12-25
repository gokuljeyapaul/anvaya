import { numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { opusHead } from './opus'
import { vorbisHead } from './vorbis'

/**
 * Every way of packing sound and pictures that a WebM from a phone or a browser may use, and what its decoder needs
 * to begin. Anything may be written behind that, so it is cut off there.
 */
const NEEDED = new Map<string, (all: Bytes) => Bytes>([
  ['A_OPUS', opusHead],
  ['A_VORBIS', vorbisHead],
  ['A_FLAC', flac],
  ['A_PCM/INT/LIT', none],
  ['A_PCM/FLOAT/IEEE', none],
  ['V_VP8', none],
  ['V_VP9', vp9],
  ['V_AV1', av1],
  ['V_MPEG4/ISO/AVC', avc],
])

export const isKnownCodec = (name: string) => NEEDED.has(name)

export function neededBy(codec: string, all: Bytes): Bytes {
  const needed = NEEDED.get(codec)
  if (!needed) throw new Unclean()
  return needed(all)
}

function none(): Bytes {
  return new Uint8Array()
}

/** Only the first block, about the sound itself. Marked as the last, because the others may say anything. */
function flac(all: Bytes): Bytes {
  const [BEGINS, LAST, LENGTH] = [4, 0x80, 42]
  if (all.length < LENGTH || textAt(all, 0, BEGINS) !== 'fLaC') return none()
  const needed = all.slice(0, LENGTH)
  needed[BEGINS] = LAST
  return needed
}

/** A few facts of one byte each: which, how long, and what. */
function vp9(all: Bytes): Bytes {
  let at = 0
  while (at + 3 <= all.length && numberAt(all, at, 1) <= 4 && numberAt(all, at + 1, 1) === 1) at += 3
  return part(all, 0, at)
}

/** Four bytes, then only the one about the whole film. */
function av1(all: Bytes): Bytes {
  if (all.length <= 4) return all
  const [ABOUT_ALL, HAS_SIZE] = [1, 2]
  const first = numberAt(all, 4, 1)
  const size = numberAt(all, 5, 1)
  if (((first >> 3) & 15) !== ABOUT_ALL || (first & HAS_SIZE) === 0 || size > 127) throw new Unclean()
  return part(all, 0, 6 + size)
}

/** Two lists of settings, and for the finest pictures four bytes more. */
function avc(all: Bytes): Bytes {
  const FINE = [100, 110, 122, 144]
  let at = 5
  for (const countIn of [0x1f, 0xff]) {
    const count = numberAt(all, at, 1) & countIn
    at += 1
    for (let i = 0; i < count; i += 1) at += 2 + numberAt(all, at, 2)
  }
  const isFine = FINE.includes(numberAt(all, 1, 1)) && all.length >= at + 4 && textAt(all, at + 3, 1) === '\0'
  return part(all, 0, isFine ? at + 4 : at)
}
