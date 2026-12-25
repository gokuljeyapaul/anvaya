import { numberAt, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { applyRules, boxesIn, hide } from './boxes'
import type { Box, Rules } from './boxes'
import { zeros } from './changes'
import type { Change } from './changes'
import { usualSizesIn } from './mp4-pieces'
import type { UsualSizes } from './mp4-pieces'
import { MOST_STRETCHES, samplesOf } from './mp4-samples'
import type { Stretch } from './mp4-samples'
import { describeSound, playedAs } from './mp4-sound'
import type { Played } from './mp4-sound'

const ENTRY_HEADER = 8
/** Within a picture track's description: the name of the camera's encoder, and where the boxes inside it begin. */
const [ENCODER_FROM, ENCODER_TO, PICTURE_BOXES] = [50, 82, 86]
const MOST_TRACKS = 20
const MOST_EDITS = 100
/** Where an edit begins that plays nothing: -1, in four bytes or in eight. */
const NOWHERE = 0xffffffff

const keep = (...types: string[]): Rules => Object.fromEntries(types.map((type) => [type, 'keep' as const]))

/** When it was filmed, and when it was last changed. */
function forgetTimes(bytes: Bytes, { start, end }: Box): Change[] {
  const version = numberAt(bytes, start, 1)
  const size = 4 + (version === 1 ? 16 : 8)
  if (version > 1 || start + size > end) throw new Unclean()
  return [zeros(start + 4, start + size)]
}

/** The name at the end is free text. */
function forgetName(_bytes: Bytes, { start, end }: Box): Change[] {
  if (end - start < 24) throw new Unclean()
  return [zeros(start + 24, end)]
}

/** Says which file the film is in. It must be this one, and then the name of a file is only a leftover. */
function onlyThisFile(bytes: Bytes, { start, end }: Box): Change[] {
  return boxesIn(bytes, start + 8, end).map((entry) => {
    if (entry.end - entry.start < 4 || (numberAt(bytes, entry.start, 4) & 1) !== 1) throw new Unclean()
    return zeros(entry.start + 4, entry.end)
  })
}

function describePicture(bytes: Bytes, { start, end }: Box): Change[] {
  return boxesIn(bytes, start + 8, end).flatMap((entry) => {
    const at = entry.start - ENTRY_HEADER
    if (at + PICTURE_BOXES > entry.end) throw new Unclean()
    const inside = boxesIn(bytes, at + PICTURE_BOXES, entry.end)
    return [zeros(at + ENCODER_FROM, at + ENCODER_TO), ...applyRules(bytes, inside, ABOUT_PICTURE)]
  })
}

/** How it is packed, and its colours and shape. */
const ABOUT_PICTURE = keep(
  ...'avcC hvcC vpcC av1C esds dvcC dvvC dvwC hvcE lhvC d263 btrt'.split(' '),
  ...'colr pasp clap fiel gama mdcv clli cclv amve SmDm CoLL'.split(' '),
)

const samples = 'stts ctts cslg stsc stsz stz2 stco co64 stss stps stsh sdtp sgpd sbgp subs saiz saio padb'.split(' ')
const track = (isPicture: boolean): Rules => ({
  ...keep('edts', 'tapt', 'load'),
  tkhd: forgetTimes,
  mdia: {
    open: {
      ...keep('elng'),
      mdhd: forgetTimes,
      hdlr: forgetName,
      minf: {
        open: {
          ...keep('vmhd', 'smhd', 'nmhd'),
          hdlr: forgetName,
          dinf: { open: { dref: onlyThisFile } },
          stbl: { open: { ...keep(...samples), stsd: isPicture ? describePicture : describeSound } },
        },
      },
    },
  },
})
const [PICTURE_TRACK, SOUND_TRACK] = [track(true), track(false)]
const INDEX: Rules = { mvhd: forgetTimes, mvex: { open: keep('mehd', 'trex', 'leva') } }
const PIECE: Rules = {
  ...keep('mfhd'),
  traf: { many: true, open: keep('tfhd', 'tfdt', 'trun', 'sbgp', 'sgpd', 'subs', 'saiz', 'saio', 'senc') },
}

export interface CleanIndex {
  /** Counted from the start of the index. */
  changes: Change[]
  /** Where its pictures and sound are, counted from the start of the file. */
  played: Stretch[]
  usualSizes: UsualSizes
  pictures: number
  sounds: number
  hidesTracks: boolean
  /** How its sound is played. Null when nobody can tell, or there is more than one. */
  sound: Played | null
  /** How long it says that it lasts. Null for one that is recorded in pieces, which doesn't know. */
  filmMs: number | null
}

/** Phones write the place as a track of its own, beside the picture and the sound, so only those two are kept. */
export function cleanIndex(bytes: Bytes, index: Box): CleanIndex {
  const boxes = boxesIn(bytes, index.start, index.end)
  const tracks = boxes.filter(({ type }) => type === 'trak').map((box) => ({ box, plays: whatItPlays(bytes, box) }))
  if (tracks.length > MOST_TRACKS) throw new Unclean()
  const kept = tracks.filter(({ plays }) => plays === 'vide' || plays === 'soun')
  const [sound, another] = kept.filter(({ plays }) => plays === 'soun')
  const played: Stretch[] = []
  for (const { box } of kept) {
    for (const stretch of samplesOf(bytes, box)) played.push(stretch)
    if (played.length > MOST_STRETCHES) throw new Unclean()
  }
  return {
    changes: [
      ...applyRules(
        bytes,
        boxes.filter(({ type }) => type !== 'trak'),
        INDEX,
      ),
      ...tracks.flatMap(({ box, plays }) => cleanTrack(bytes, box, plays)),
    ],
    played,
    usualSizes: usualSizesIn(bytes, index),
    pictures: tracks.filter(({ plays }) => plays === 'vide').length,
    sounds: tracks.filter(({ plays }) => plays === 'soun').length,
    hidesTracks: kept.length < tracks.length,
    sound: sound && !another && playsOnce(bytes, sound.box) ? playedAs(bytes, sound.box) : null,
    filmMs: lengthIn(bytes, boxes),
  }
}

/** Only what the file says. Good enough to keep films short, and never for what something costs. */
function lengthIn(bytes: Bytes, boxes: Box[]): number | null {
  const about = boxes.find(({ type }) => type === 'mvhd')
  if (!about) return null
  const isLong = numberAt(bytes, about.start, 1) === 1
  const at = about.start + (isLong ? 20 : 12)
  const size = isLong ? 8 : 4
  if (at + 4 + size > about.end) throw new Unclean()
  const [aSecond, length] = [numberAt(bytes, at, 4), numberAt(bytes, at + 4, size)]
  const isSaid = aSecond > 0 && length > 0 && length < 2 ** (8 * size) - 1
  return isSaid ? (length / aSecond) * 1000 : null
}

/** A list of edits can play the same minute again and again. A real recording has one, or one that only waits as well. */
function playsOnce(bytes: Bytes, track: Box): boolean {
  const lists = boxesIn(bytes, track.start, track.end)
    .filter(({ type }) => type === 'edts')
    .flatMap(({ start, end }) => boxesIn(bytes, start, end).filter(({ type }) => type === 'elst'))
  const edits = lists.flatMap(({ start, end }) => {
    const size = numberAt(bytes, start, 1) === 1 ? 8 : 4
    const [first, each, count] = [start + 8, 2 * size + 4, numberAt(bytes, start + 4, 4)]
    if (count > MOST_EDITS) return Array<number>(MOST_EDITS).fill(0)
    if (first + count * each > end) throw new Unclean()
    return Array.from({ length: count }, (_, i) => numberAt(bytes, first + i * each + size, size))
  })
  return edits.filter((from) => from < NOWHERE).length <= 1
}

function cleanTrack(bytes: Bytes, box: Box, plays: string): Change[] {
  if (plays !== 'vide' && plays !== 'soun') return hide(box)
  return applyRules(bytes, boxesIn(bytes, box.start, box.end), plays === 'vide' ? PICTURE_TRACK : SOUND_TRACK)
}

function whatItPlays(bytes: Bytes, box: Box): string {
  const media = boxesIn(bytes, box.start, box.end).filter(({ type }) => type === 'mdia')
  const handlers = media.flatMap(({ start, end }) => boxesIn(bytes, start, end)).filter(({ type }) => type === 'hdlr')
  const [handler] = handlers
  if (!handler || handlers.length > 1 || handler.end - handler.start < 24) throw new Unclean()
  return textAt(bytes, handler.start + 8, 4)
}

/** Browsers write a film in pieces, each with a small index of its own. */
export const cleanPiece = (bytes: Bytes, piece: Box): Change[] =>
  applyRules(bytes, boxesIn(bytes, piece.start, piece.end), PIECE)
