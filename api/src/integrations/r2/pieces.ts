type Bytes = Uint8Array<ArrayBuffer>

class NotTheSizeItSaid extends Error {
  override readonly name = 'NotTheSizeItSaid'

  constructor() {
    super('A file was not the size it said')
  }
}

/**
 * Cuts a file into pieces of the same size, with only the last one smaller. Holds one at a time. Fails unless exactly
 * `size` bytes arrive, so don't trust the pieces until it has ended.
 */
export async function* piecesOf(content: ReadableStream<Bytes>, size: number, most: number): AsyncGenerator<Bytes> {
  let left = size
  let piece = new Uint8Array(Math.min(most, left))
  let filled = 0
  // Leaving this loop early also tells whoever sends the file to stop.
  for await (const arrived of content as unknown as AsyncIterable<Bytes>) {
    if (arrived.length > left - filled) throw new NotTheSizeItSaid()
    for (let rest = arrived; rest.length > 0;) {
      const next = rest.subarray(0, piece.length - filled)
      piece.set(next, filled)
      filled += next.length
      rest = rest.subarray(next.length)
      if (filled < piece.length) continue
      yield piece
      left -= filled
      piece = new Uint8Array(Math.min(most, left))
      filled = 0
    }
  }
  if (left > 0 || size === 0) throw new NotTheSizeItSaid()
}
