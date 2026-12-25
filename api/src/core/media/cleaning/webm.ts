import { bytesOf, joined, numberAt, textAt, Unclean, zerosFor } from './bytes'
import type { Bytes, Heard } from './bytes'
import { isKnownCodec, neededBy } from './codecs'
import { readElement, voidHeader } from './ebml'
import type { Element, Source } from './ebml'
import { opusMs } from './opus'
import { FILE } from './webm-rules'
import type { Rule, Rules } from './webm-rules'

interface Parent {
  rules: Rules
  end: number
  unsized: boolean
}

const [PICTURE, SOUND] = [1, 2]
const TRACK = 0xae
const MOST_ELEMENTS = 500_000
const PIECE = 64 * 1024

/** What a film must have, counted as it goes by. */
interface Found {
  elements: number
  blocks: number
  pictures: number
  sounds: number
  /** Tracks that haven't said what they play. */
  untyped: number
  /** How the track that is going by is packed, and how often anything said that. */
  codec: string
  codecs: number
}

/** Enough to say how long the sound in a block lasts: which track, when, how it is packed, and two bytes of sound. */
const BLOCK_START = 6
const BLOCK_HEADER = 4
const SEVERAL_FRAMES = 0x06
/** Set when the number of the track is one byte, so that the sound begins where we look for it. */
const SHORT_NUMBER = 0x80

/**
 * Hides what a film tells about its family while it streams past. Hidden elements keep their size, so the index
 * still leads to the right places. Throws, perhaps near the end, when something isn't as it should be. A film has
 * pictures. A voice has only sound, and `heard` gets how long it lasts.
 */
export async function* cleanWebm(source: Source, size: number, heard: Heard, isVoice: boolean): AsyncGenerator<Bytes> {
  const parents: Parent[] = [{ rules: FILE, end: size, unsized: false }]
  const found: Found = { elements: 0, blocks: 0, pictures: 0, sounds: 0, untyped: 0, codec: '', codecs: 0 }

  while (source.at() < size) {
    const element = await readElement(source)
    const parent = parentOf(parents, element, source.at() - element.header.length)
    const rule = parent.rules[element.id]
    count(found, element, rule)
    if (typeof rule === 'object') {
      parents.push(open(source, element, parent, rule))
      yield element.header
    } else {
      if (endOf(source, element, parent) === null) throw new Unclean()
      if (isAboutTrack(rule)) yield await aboutTrack(source, element, rule, found)
      else if (rule === 'block' && isVoice) yield* block(source, element, found, heard)
      else yield* content(source, element, rule)
    }
  }
  if (!playsAs(isVoice, found)) throw new Unclean()
  if (!isOneSound(found)) heard.ms = null
}

/** With another track, or another kind of sound for the same one, nobody knows which of them is played. */
const isOneSound = ({ sounds, codecs }: Found) => sounds === 1 && codecs === 1

function playsAs(isVoice: boolean, { pictures, sounds, blocks, untyped }: Found): boolean {
  const isRight = isVoice ? pictures === 0 && sounds > 0 : pictures > 0
  return isRight && blocks > 0 && untyped === 0
}

const ABOUT_TRACK = ['type', 'codec', 'private'] as const
type AboutTrack = (typeof ABOUT_TRACK)[number]
const isAboutTrack = (rule: Rule | undefined): rule is AboutTrack => ABOUT_TRACK.some((one) => one === rule)

function count(found: Found, { id }: Element, rule: Rule | undefined): void {
  found.elements += 1
  if (found.elements > MOST_ELEMENTS) throw new Unclean()
  if (rule === 'block') found.blocks += 1
  if (rule === 'type') found.untyped -= 1
  if (id === TRACK && typeof rule === 'object') found.untyped += 1
}

/** Null when it doesn't say. */
function endOf(source: Source, { size }: Element, parent: Parent): number | null {
  if (size === null) return null
  const end = source.at() + size
  if (end > parent.end) throw new Unclean()
  return end
}

function open(source: Source, element: Element, parent: Parent, rule: Exclude<Rule, string>): Parent {
  const end = endOf(source, element, parent)
  if (end === null && !rule.mayBeUnsized) throw new Unclean()
  return { rules: rule.open, end: end ?? parent.end, unsized: end === null }
}

/** Something unsized lasts until an element that belongs beside it, not in it. */
function parentOf(parents: Parent[], { id }: Element, at: number): Parent {
  for (;;) {
    const [outer, parent] = [parents.at(-2), parents.at(-1)]
    if (!parent) throw new Unclean()
    const isOver = at >= parent.end || (parent.unsized && !(id in parent.rules) && outer && id in outer.rules)
    if (!isOver) return parent
    parents.pop()
  }
}

async function aboutTrack(source: Source, element: Element, rule: AboutTrack, found: Found): Promise<Bytes> {
  const { header } = element
  const said = await source.take(element.size ?? 0)
  if (rule === 'private') return settings(element, said, neededBy(found.codec, said))
  if (rule === 'codec') {
    found.codec = textAt(said, 0, said.length)
    found.codecs += 1
    if (!isKnownCodec(found.codec)) throw new Unclean()
  } else {
    // Only pictures and sound. A track of anything else could say where it was filmed.
    const type = said.length === 1 ? numberAt(said, 0, 1) : 0
    if (type !== PICTURE && type !== SOUND) throw new Unclean()
    found[type === PICTURE ? 'pictures' : 'sounds'] += 1
  }
  return joined([header, said])
}

/** Says its new size in as many bytes as before. What was cut off becomes an element that players skip. */
function settings({ id, header }: Element, said: Bytes, needed: Bytes): Bytes {
  const left = said.length - needed.length
  if (left === 0) return joined([header, needed])
  if (left === 1) throw new Unclean()
  const width = header.length - bytesOfId(id)
  const size = bytesOf(needed.length, width)
  size[0] = (size[0] ?? 0) | (0x80 >> (width - 1))
  const empty = voidHeader(left, Math.min(left, 3))
  return joined([header.subarray(0, header.length - width), size, needed, empty.header, new Uint8Array(empty.left)])
}

const bytesOfId = (id: number) => Math.ceil((32 - Math.clz32(id)) / 8)

const isPlain = (start: Bytes) =>
  (numberAt(start, 0, 1) & SHORT_NUMBER) !== 0 && (numberAt(start, BLOCK_HEADER - 1, 1) & SEVERAL_FRAMES) === 0

/** Counts how long a voice lasts, by what a decoder goes by and not by what the file says. */
async function* block(source: Source, { header, size }: Element, found: Found, heard: Heard): AsyncGenerator<Bytes> {
  const length = size ?? 0
  const start = await source.take(Math.min(length, BLOCK_START))
  // More frames in one block, or another kind of sound: it can't be counted this way.
  if (!isOneSound(found) || found.codec !== 'A_OPUS' || !isPlain(start)) heard.ms = null
  else if (heard.ms !== null) heard.ms += opusMs(start.subarray(BLOCK_HEADER))
  yield header
  yield start
  yield* source.pass(length - start.length)
}

async function* content(
  source: Source,
  { header, size }: Element,
  rule: 'keep' | 'blank' | 'block' | undefined,
): AsyncGenerator<Bytes> {
  const length = size ?? 0
  if (rule === 'keep' || rule === 'block') {
    yield header
    yield* source.pass(length)
    return
  }
  const hidden = rule === 'blank' ? { header, left: length } : voidHeader(header.length + length, header.length)
  yield hidden.header
  yield* zerosFor(hidden.left)
  await source.skip(length)
}

/** Puts small pieces together, because a film has many thousands of them. */
export async function* packed(pieces: AsyncGenerator<Bytes>): AsyncGenerator<Bytes> {
  let [box, used] = [new Uint8Array(PIECE), 0]
  for await (const piece of pieces) {
    if (used + piece.length > PIECE) {
      yield box.subarray(0, used)
      ;[box, used] = [new Uint8Array(PIECE), 0]
    }
    if (piece.length >= PIECE) yield piece
    else {
      box.set(piece, used)
      used += piece.length
    }
  }
  if (used > 0) yield box.subarray(0, used)
}
