import { bytesOf, joined, Unclean } from './bytes'
import type { Bytes } from './bytes'

/** WebM files are elements, some with more elements inside. */
export interface Element {
  id: number
  /** Null when whoever wrote it didn't know yet. */
  size: number | null
  /** The bytes that said all this. */
  header: Bytes
}

/** Reads a stream a little at a time, and always knows how far it has come. */
export interface Source {
  at: () => number
  /** Only for a little, because it is kept in memory. */
  take: (count: number) => Promise<Bytes>
  /** Hands over that many bytes as they arrive. */
  pass: (count: number) => AsyncGenerator<Bytes>
  /** Lets that many bytes go by. */
  skip: (count: number) => Promise<void>
  close: () => Promise<void>
}

/** As much as one page of an Ogg. */
const MOST_TAKEN = 0xffff

export function sourceOf(stream: ReadableStream<Bytes>): Source {
  const reader = stream.getReader()
  let [at, held]: [number, Bytes] = [0, new Uint8Array()]

  async function next(most: number): Promise<Bytes> {
    while (held.length === 0) {
      const { done, value } = await reader.read()
      if (done) throw new Unclean()
      held = value
    }
    const piece = held.subarray(0, most)
    held = held.subarray(piece.length)
    at += piece.length
    return piece
  }

  async function* pass(count: number): AsyncGenerator<Bytes> {
    for (let left = count; left > 0;) {
      const piece = await next(left)
      left -= piece.length
      yield piece
    }
  }

  return {
    at: () => at,
    pass,
    async skip(count) {
      for (let left = count; left > 0;) left -= (await next(left)).length
    },
    close: () => reader.cancel(),
    async take(count) {
      if (count > MOST_TAKEN) throw new Unclean()
      const pieces: Bytes[] = []
      for await (const piece of pass(count)) pieces.push(piece)
      return pieces.length === 1 && pieces[0] ? pieces[0] : joined(pieces)
    },
  }
}

/** The zeros a number begins with say how many bytes it has. */
const widthOf = (first: number) => Math.clz32(first) - 23

export async function readElement(source: Source): Promise<Element> {
  const [idStart, idWidth] = await firstByte(source)
  if (idWidth > 4) throw new Unclean()
  const id = joined([idStart, await source.take(idWidth - 1)])
  const [sizeStart, sizeWidth] = await firstByte(source)
  if (sizeWidth > 8) throw new Unclean()
  const size = joined([sizeStart, await source.take(sizeWidth - 1)])

  const digits = [(size[0] ?? 0) & (0xff >> sizeWidth), ...size.subarray(1)]
  const isUnknown = digits.every((digit, i) => digit === (i === 0 ? 0xff >> sizeWidth : 0xff))
  const asNumber = (all: Iterable<number>) => [...all].reduce((sum, digit) => sum * 256 + digit, 0)
  return { id: asNumber(id), size: isUnknown ? null : asNumber(digits), header: joined([id, size]) }
}

async function firstByte(source: Source): Promise<[Bytes, number]> {
  const byte = await source.take(1)
  return [byte, widthOf(byte[0] ?? 0)]
}

/** The header of an element that players skip, for one that takes up this many bytes altogether. */
export function voidHeader(total: number, header: number): { header: Bytes; left: number } {
  const width = Math.min(8, header - 1)
  const left = total - 1 - width
  const size = bytesOf(left, width)
  size[0] = (size[0] ?? 0) | (0x80 >> (width - 1))
  return { header: joined([Uint8Array.of(0xec), size]), left }
}
