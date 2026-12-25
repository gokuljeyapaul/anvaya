import { Unclean } from './bytes'
import type { Bytes, Heard, Upload } from './bytes'
import { boxIn, HEADER, hide } from './boxes'
import type { Box } from './boxes'
import { zeros } from './changes'
import type { Change } from './changes'
import { cleanIndex, cleanPiece } from './mp4-index'
import type { CleanIndex } from './mp4-index'
import { samplesOfPiece } from './mp4-pieces'
import { MOST_STRETCHES } from './mp4-samples'
import type { Stretch } from './mp4-samples'
import { SAMPLES_IN_A_PACKET } from './mp4-sound'
import type { Played } from './mp4-sound'
import { readerOf } from './window'
import type { Read } from './window'

const MB = 1024 * 1024
/** Three hours of sound have an index of about 3 MB. */
const BIGGEST_INDEX = 8 * MB
const MOST_BOXES = 100_000
/** Enough for any real film, and few enough to remember. */
const MOST_CHANGES = 100_000
const HARMLESS = ['ftyp', 'styp', 'sidx', 'ssix', 'mfra']

/**
 * Finds every byte to write over in a film or a voice, without reading what it plays.
 * Throws when it can't be sure of having found them all.
 */
export async function planMp4(file: Upload, kind: 'voice' | 'video'): Promise<{ changes: Change[]; heard: Heard }> {
  const read = readerOf(file)
  const changes: Change[] = []
  const played: Box[] = []
  const indexes: CleanIndex[] = []
  const inPieces: Stretch[] = []
  let pieces = 0

  for await (const box of topBoxes(file.size, read)) {
    if (box.type === 'mdat') played.push(box)
    else if (box.type === 'moov') {
      const index = await inMemory(read, box, cleanIndex)
      indexes.push(index)
      add(changes, moved(index.changes, box))
    } else if (box.type === 'moof') {
      const [index] = indexes
      if (!index) throw new Unclean()
      pieces += 1
      add(changes, moved(await inMemory(read, box, cleanPiece), box))
      const stretches = await inMemory(read, box, (bytes, piece) =>
        samplesOfPiece(bytes, piece, box.typeAt - 4, index.usualSizes),
      )
      for (const stretch of stretches) inPieces.push(stretch)
      if (inPieces.length > MOST_STRETCHES) throw new Unclean()
    } else if (!HARMLESS.includes(box.type)) add(changes, hide(box))
  }
  const index = whole(indexes, played, pieces, kind)
  const stretches = [...index.played, ...inPieces]
  add(changes, notPlayed(stretches, played))
  return { changes, heard: kind === 'voice' ? heardIn(stretches, index.sound) : { ms: index.filmMs } }
}

/** The one index of a film that has everything it needs. */
function whole(indexes: CleanIndex[], played: Box[], pieces: number, kind: 'voice' | 'video'): CleanIndex {
  const [index] = indexes
  if (!index || indexes.length > 1 || played.length === 0 || !plays(index, kind)) throw new Unclean()
  // Finding a hidden track in every piece is more than we can be sure of.
  if (pieces > 0 && index.hidesTracks) throw new Unclean()
  return index
}

/** A voice has only sound, so every packet counts. */
function heardIn(stretches: Stretch[], sound: Played | null): Heard {
  if (!sound || stretches.some(({ biggest }) => biggest > sound.mostBytes)) return { ms: null }
  const packets = stretches.reduce((sum, { samples }) => sum + samples, 0)
  return { ms: (packets * SAMPLES_IN_A_PACKET * 1000) / sound.rate }
}

function add(changes: Change[], more: Change[]): void {
  if (changes.length + more.length > MOST_CHANGES) throw new Unclean()
  for (const change of more) changes.push(change)
}

const plays = ({ pictures, sounds }: CleanIndex, kind: 'voice' | 'video') =>
  kind === 'video' ? pictures > 0 : pictures === 0 && sounds > 0

async function* topBoxes(size: number, read: Read): AsyncGenerator<Box> {
  let count = 0
  for (let at = 0; at < size;) {
    count += 1
    if (count > MOST_BOXES) throw new Unclean()
    const box = boxIn(await read(at, Math.min(at + HEADER, size)), at, size)
    yield box
    at = box.end
  }
}

/** Gives the work the box alone, as if it began at zero. */
async function inMemory<T>(read: Read, box: Box, work: (bytes: Bytes, box: Box) => T): Promise<T> {
  const from = box.typeAt - 4
  const size = box.end - from
  if (size > BIGGEST_INDEX) throw new Unclean()
  return work(await read(from, box.end), { type: box.type, typeAt: 4, start: box.start - from, end: size })
}

const moved = (changes: Change[], { typeAt }: Box): Change[] =>
  changes.map((change) => ({ ...change, from: change.from + typeAt - 4, to: change.to + typeAt - 4 }))

/** What lies between the pictures and the sound, and belongs to neither: a hidden track, or something put there. */
function notPlayed(stretches: Stretch[], boxes: Box[]): Change[] {
  const inFile = stretches.toSorted((a, b) => a.from - b.from)
  const changes: Change[] = []
  let next = 0
  for (const { start, end } of boxes) {
    let at = start
    for (let stretch = inFile[next]; stretch && stretch.from < end; stretch = inFile[next]) {
      next += 1
      if (stretch.from > at) changes.push(zeros(at, stretch.from))
      at = Math.max(at, stretch.to ?? inFile[next]?.from ?? end)
    }
    if (at < end) changes.push(zeros(at, end))
  }
  return changes
}
