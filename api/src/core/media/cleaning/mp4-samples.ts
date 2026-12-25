import { numberAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { boxesIn } from './boxes'
import type { Box } from './boxes'

/** In a whole film. Three hours of sound have about 11,000, and every one of them is remembered. */
export const MOST_STRETCHES = 50_000

interface Table {
  /** Where the first row is. */
  at: number
  rows: number
}

/** Everything a track says about where its content is, and how it is packed. */
export const tablesIn = (bytes: Bytes, track: Box): Box[] =>
  inside(bytes, inside(bytes, inside(bytes, [track], 'mdia'), 'minf'), 'stbl').flatMap(({ start, end }) =>
    boxesIn(bytes, start, end),
  )

/** Something the file plays. `to` is null when it doesn't really say where that ends. */
export interface Stretch {
  from: number
  to: number | null
  /** How many pictures, or packets of sound, are in it. */
  samples: number
  /** How big the biggest of them is. */
  biggest: number
}

/** Where in the file a track's content is: one stretch for each chunk. */
export function samplesOf(bytes: Bytes, track: Box): Stretch[] {
  const boxes = tablesIn(bytes, track)
  const find = (type: string) => boxes.find((box) => box.type === type)
  const long = find('co64')
  const [places, runs, sizes] = [long ?? find('stco'), find('stsc'), find('stsz')]
  if (!places || !runs || !sizes) throw new Unclean()

  const chunks = tableIn(bytes, places, 4, long ? 8 : 4)
  if (chunks.rows > MOST_STRETCHES) throw new Unclean()
  const perChunk = chunkLengths(bytes, tableIn(bytes, runs, 4, 12))
  const sizeOf = sampleSizes(bytes, sizes)
  let sample = 0
  return Array.from({ length: chunks.rows }, (_, chunk) => {
    const from = numberAt(bytes, chunks.at + chunk * (long ? 8 : 4), long ? 8 : 4)
    const count = perChunk(chunk + 1)
    const { size, biggest } = sizeOf(sample, count)
    sample += count
    return { from, to: size === null ? null : from + size, samples: count, biggest }
  })
}

const inside = (bytes: Bytes, boxes: Box[], type: string) =>
  boxes.flatMap(({ start, end }) => boxesIn(bytes, start, end)).filter((box) => box.type === type)

/** Never believes a number of rows that the box has no room for. */
function tableIn(bytes: Bytes, { start, end }: Box, countAt: number, rowSize: number): Table {
  const rows = numberAt(bytes, start + countAt, 4)
  const at = start + countAt + 4
  if (at + rows * rowSize > end) throw new Unclean()
  return { at, rows }
}

/** How many samples each chunk holds. A row counts from its first chunk until the next row's. */
function chunkLengths(bytes: Bytes, { at, rows }: Table): (chunk: number) => number {
  let row = 0
  return (chunk) => {
    while (row + 1 < rows && numberAt(bytes, at + (row + 1) * 12, 4) <= chunk) row += 1
    if (rows === 0 || numberAt(bytes, at + row * 12, 4) > chunk) throw new Unclean()
    return numberAt(bytes, at + row * 12 + 4, 4)
  }
}

/** `size` is null when the file doesn't really say it. */
interface Sizes {
  size: number | null
  biggest: number
}

/** The size of some samples in a row. They are all as big as each other, or each has a size in the table. */
function sampleSizes(bytes: Bytes, box: Box): (from: number, count: number) => Sizes {
  const all = numberAt(bytes, box.start + 4, 4)
  const { at, rows } = all > 0 ? { at: 0, rows: numberAt(bytes, box.start + 8, 4) } : tableIn(bytes, box, 8, 4)
  return (from, count) => {
    if (from + count > rows) throw new Unclean()
    // Older QuickTime files say 1 for sound that is bigger than that.
    if (all === 1) return { size: null, biggest: Infinity }
    if (all > 0) return { size: all * count, biggest: all }
    let [size, biggest] = [0, 0]
    for (let i = from; i < from + count; i += 1) {
      const one = numberAt(bytes, at + i * 4, 4)
      size += one
      biggest = Math.max(biggest, one)
    }
    return { size, biggest }
  }
}
