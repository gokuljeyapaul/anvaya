export type Bytes = Uint8Array<ArrayBuffer>

/** A file from a stranger's phone. Nothing it says about itself is believed. */
export interface Upload {
  size: number
  /** From one byte up to, but not including, another. */
  read: (from: number, to: number) => Promise<ReadableStream<Bytes>>
}

/** How long the sound lasts, once all of it went by. Counted, not believed. Null when it can't be counted. */
export interface Heard {
  ms: number | null
}

/** We can't tell for certain what is in this file, so nobody gets to see it. */
export class Unclean extends Error {
  override name = 'Unclean'
}

/** Every pixel takes four bytes on the phone of whoever opens it, however small the file is. */
const MOST_PIXELS = 50_000_000

export function checkPixels(width: number, height: number): void {
  if (width === 0 || height === 0 || width * height > MOST_PIXELS) throw new Unclean()
}

/** A picture in more pieces than any camera makes would fill the memory with their addresses alone. */
const MOST_PARTS = 10_000

/** Collects what is kept of a picture. */
export function keepOneMore(kept: Bytes[], one: Bytes): void {
  if (kept.length === MOST_PARTS) throw new Unclean()
  kept.push(one)
}

/** Throws past the end, so no reader can run off a file. */
export function part(bytes: Bytes, from: number, to: number): Bytes {
  if (from < 0 || to < from || to > bytes.length) throw new Unclean()
  return bytes.subarray(from, to)
}

export function numberAt(bytes: Bytes, at: number, size: 1 | 2 | 3 | 4 | 8, littleEndian = false): number {
  const digits = part(bytes, at, at + size)
  let number = 0
  for (let i = 0; i < size; i += 1) number = number * 256 + (digits[littleEndian ? size - 1 - i : i] ?? 0)
  return number
}

/** One letter per byte. */
export const textAt = (bytes: Bytes, at: number, size: number): string =>
  String.fromCharCode(...part(bytes, at, at + size))

export const lettersOf = (text: string): Bytes => Uint8Array.from(text, (letter) => letter.charCodeAt(0))

export function bytesOf(number: number, size: number, littleEndian = false): Bytes {
  const bytes = new Uint8Array(size)
  for (let i = 0, left = number; i < size; i += 1, left = Math.floor(left / 256)) {
    bytes[littleEndian ? i : size - 1 - i] = left % 256
  }
  return bytes
}

export function joined(parts: Bytes[]): Bytes {
  const whole = new Uint8Array(parts.reduce((sum, one) => sum + one.length, 0))
  let at = 0
  for (const one of parts) {
    whole.set(one, at)
    at += one.length
  }
  return whole
}

const PIECE = 64 * 1024

/** This many zeros, a piece at a time. */
export function* zerosFor(count: number): Generator<Bytes> {
  for (let left = count; left > 0; left -= PIECE) yield new Uint8Array(Math.min(left, PIECE))
}

/** A stream, piece by piece. The types of a browser don't know that it can be read like this. */
export const streamed = (content: ReadableStream<Bytes>) => content as unknown as AsyncIterable<Bytes>

export async function readAll(content: ReadableStream<Bytes>): Promise<Bytes> {
  return new Uint8Array(await new Response(content).arrayBuffer())
}
