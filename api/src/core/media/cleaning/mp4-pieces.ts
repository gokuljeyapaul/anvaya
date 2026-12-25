import { numberAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { boxesIn } from './boxes'
import type { Box } from './boxes'
import type { Stretch } from './mp4-samples'

/** What the small index of a piece may leave out, told once for the whole film: how big a sample of each track is. */
export type UsualSizes = ReadonlyMap<number, number>

export function usualSizesIn(bytes: Bytes, index: Box): UsualSizes {
  const extended = boxesIn(bytes, index.start, index.end).filter(({ type }) => type === 'mvex')
  const usual = extended.flatMap(({ start, end }) => boxesIn(bytes, start, end)).filter(({ type }) => type === 'trex')
  return new Map(usual.map(({ start }) => [numberAt(bytes, start + 4, 4), numberAt(bytes, start + 16, 4)]))
}

/** Where in the file the content of one piece is. `at` is where the piece itself begins. */
export function samplesOfPiece(bytes: Bytes, piece: Box, at: number, usual: UsualSizes): Stretch[] {
  const stretches: Stretch[] = []
  let end = at
  for (const track of boxesIn(bytes, piece.start, piece.end).filter(({ type }) => type === 'traf')) {
    const boxes = boxesIn(bytes, track.start, track.end)
    const header = boxes.find(({ type }) => type === 'tfhd')
    if (!header) throw new Unclean()
    const { base, size } = readHeader(bytes, header, usual, { piece: at, before: end })
    end = base
    for (const run of boxes.filter(({ type }) => type === 'trun')) {
      const { offset, length, ...packed } = readRun(bytes, run, size)
      const from = offset === null ? end : base + offset
      end = from + length
      stretches.push({ from, to: end, ...packed })
    }
  }
  return stretches
}

/** Reads one number after the other. Which ones there are depends on the flags. */
function readerIn(bytes: Bytes, { start, end }: Box) {
  const flags = numberAt(bytes, start + 1, 3)
  let at = start + 4
  const next = (size: 4 | 8 = 4) => {
    if (at + size > end) throw new Unclean()
    at += size
    return numberAt(bytes, at - size, size)
  }
  return { next, has: (flag: number) => (flags & flag) !== 0 }
}

/** From where its places are counted, and how big a sample is when a run doesn't say. */
function readHeader(bytes: Bytes, header: Box, usual: UsualSizes, places: { piece: number; before: number }) {
  const { next, has } = readerIn(bytes, header)
  const usualSize = usual.get(next()) ?? 0
  let base = has(0x20000) ? places.piece : places.before
  if (has(0x1)) base = next(8)
  if (has(0x2)) next()
  if (has(0x8)) next()
  return { base, size: has(0x10) ? next() : usualSize }
}

interface Run extends Pick<Stretch, 'samples' | 'biggest'> {
  offset: number | null
  length: number
}

function readRun(bytes: Bytes, run: Box, usualSize: number): Run {
  const { next, has } = readerIn(bytes, run)
  const count = next()
  // The only number here that may be below zero.
  const offset = has(0x1) ? next() | 0 : null
  if (has(0x4)) next()
  if (!has(0x200)) return { offset, length: count * usualSize, samples: count, biggest: usualSize }
  let [length, biggest] = [0, 0]
  for (let i = 0; i < count; i += 1) {
    if (has(0x100)) next()
    const size = next()
    length += size
    biggest = Math.max(biggest, size)
    if (has(0x400)) next()
    if (has(0x800)) next()
  }
  return { offset, length, samples: count, biggest }
}
