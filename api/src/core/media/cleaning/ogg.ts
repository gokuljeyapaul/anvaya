import { bytesOf, joined, numberAt, textAt, Unclean } from './bytes'
import type { Bytes, Heard } from './bytes'
import type { Source } from './ebml'
import { opusHead, opusMs } from './opus'
import { beginsWith, noOpusTags, noVorbisComments, VORBIS } from './vorbis'

const [HEADER, CHECKSUM_AT, FIRST_PAGE] = [27, 22, 2]
/** A packet goes on in the next page when its last part is this long. */
const FULL = 255

/** What each packet is. The second only says who made it, on what, and where. */
const [ABOUT, COMMENTS, HOW] = [0, 1, 2]

/** How far the sound has gone by. */
interface Sofar {
  packet: number
  isOpus: boolean
  /** A packet that began in the page before. */
  goesOn: boolean
}

/** Hides what an Ogg tells beside its sound, while it streams past. Everything keeps its size. */
export async function* cleanOgg(source: Source, size: number, heard: Heard): AsyncGenerator<Bytes> {
  const sofar: Sofar = { packet: ABOUT, isOpus: false, goesOn: false }
  let voice: string | null = null
  while (source.at() < size) {
    const { header, lengths, body } = await readPage(source)
    const name = textAt(header, 14, 4)
    voice ??= name
    const isFirst = (numberAt(header, 5, 1) & FIRST_PAGE) !== 0
    // Something else beside the sound, or behind it, like the pictures of a film.
    if (name !== voice || isFirst !== (sofar.packet === ABOUT)) throw new Unclean()
    const changed = cleanPage(body, lengths, sofar, heard)
    yield changed ? signed(header, lengths, changed) : joined([header, lengths, body])
  }
  if (sofar.packet <= (sofar.isOpus ? HOW : HOW + 1) || sofar.goesOn) throw new Unclean()
}

/** Null when nothing in it had to change. */
function cleanPage(body: Bytes, lengths: Bytes, sofar: Sofar, heard: Heard): Bytes | null {
  let changed: Bytes | null = null
  for (const { from, to, ends } of partsIn(lengths)) {
    const piece = body.subarray(from, to)
    if (sofar.packet === ABOUT) {
      if (!ends || to !== body.length) throw new Unclean()
      sofar.isOpus = isOpusHead(piece)
      heard.ms = sofar.isOpus ? 0 : null
    } else if (sofar.packet === COMMENTS) {
      changed ??= body.slice()
      changed.set(noComments(piece.length, sofar), from)
    } else if (!sofar.goesOn) listen(piece, sofar, heard)
    sofar.goesOn = !ends
    if (ends) sofar.packet += 1
  }
  return changed
}

function noComments(length: number, { isOpus, goesOn }: Sofar): Bytes {
  if (goesOn) return new Uint8Array(length)
  return isOpus ? noOpusTags(length) : noVorbisComments(length)
}

function listen(piece: Bytes, { packet, isOpus }: Sofar, heard: Heard): void {
  if (packet === HOW && !isOpus && !beginsWith(piece, VORBIS[2])) throw new Unclean()
  if (heard.ms !== null) heard.ms += opusMs(piece)
}

async function readPage(source: Source): Promise<{ header: Bytes; lengths: Bytes; body: Bytes }> {
  const header = await source.take(HEADER)
  if (textAt(header, 0, 5) !== 'OggS\0') throw new Unclean()
  const lengths = await source.take(numberAt(header, HEADER - 1, 1))
  return { header, lengths, body: await source.take(lengths.reduce((sum, one) => sum + one, 0)) }
}

/** Where each packet lies in a page, or as much of it as there is. */
function* partsIn(lengths: Bytes): Generator<{ from: number; to: number; ends: boolean }> {
  let [from, to] = [0, 0]
  for (const [i, length] of lengths.entries()) {
    to += length
    const ends = length < FULL
    if (!ends && i < lengths.length - 1) continue
    yield { from, to, ends }
    from = to
  }
}

/** Throws when it is neither of the two kinds of sound that phones and browsers record. */
function isOpusHead(piece: Bytes): boolean {
  if (beginsWith(piece, VORBIS[0]) && piece.length === 30) return false
  if (opusHead(piece).length !== piece.length) throw new Unclean()
  return true
}

/** A player skips a page whose checksum is wrong. */
function signed(header: Bytes, lengths: Bytes, body: Bytes): Bytes {
  const page = joined([header, lengths, body])
  page.fill(0, CHECKSUM_AT, CHECKSUM_AT + 4)
  let sum = 0
  for (const byte of page) {
    sum ^= byte << 24
    for (let bit = 0; bit < 8; bit += 1) sum = (sum << 1) ^ (sum < 0 ? 0x04c11db7 : 0)
  }
  page.set(bytesOf(sum >>> 0, 4, true), CHECKSUM_AT)
  return page
}
