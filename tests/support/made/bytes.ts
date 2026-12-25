export type Bytes = Uint8Array<ArrayBuffer>

/** Text one byte per letter, so "©xyz" is four bytes. */
export const text = (value: string): Bytes => Uint8Array.from(value, (letter) => letter.charCodeAt(0))
export const readText = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1')

export function join(...parts: (Uint8Array | string | number[])[]): Bytes {
  return new Uint8Array(Buffer.concat(parts.map((part) => (typeof part === 'string' ? text(part) : Buffer.from(part)))))
}

/** A whole number in this many bytes, biggest first unless told otherwise. */
export function number(value: number | bigint, size: number, littleEndian = false): Bytes {
  const bytes = Uint8Array.from({ length: size }, (_, i) =>
    Number((BigInt(value) >> BigInt(8 * (size - 1 - i))) & 255n),
  )
  return littleEndian ? bytes.reverse() : bytes
}

export function readNumber(bytes: Uint8Array, at: number, size: number, littleEndian = false): number {
  if (at < 0 || at + size > bytes.length) throw new Error(`Nothing at byte ${String(at)}`)
  const part = [...bytes.subarray(at, at + size)]
  return (littleEndian ? part.reverse() : part).reduce((sum, byte) => sum * 256 + byte, 0)
}

export const same = (one: Uint8Array, other: Uint8Array): boolean => Buffer.from(one).equals(other)
