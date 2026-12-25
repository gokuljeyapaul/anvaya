import { numberAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { readElement, voidHeader } from './ebml'
import type { Element, Source } from './ebml'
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
  /** Tracks that haven't said what they play. */
  untyped: number
}

/**
 * Hides what a film tells about its family while it streams past. Hidden elements keep their size, so the index
 * still leads to the right places. Throws, perhaps near the end, when something isn't as it should be.
 */
export async function* cleanWebm(source: Source, size: number): AsyncGenerator<Bytes> {
  const parents: Parent[] = [{ rules: FILE, end: size, unsized: false }]
  const found: Found = { elements: 0, blocks: 0, pictures: 0, untyped: 0 }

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
      if (rule === 'type') found.pictures += yield* trackType(source, element)
      else yield* content(source, element, rule)
    }
  }
  if (found.pictures === 0 || found.blocks === 0 || found.untyped !== 0) throw new Unclean()
}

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

/** Only pictures and sound. A track of anything else could say where it was filmed. */
async function* trackType(source: Source, { header, size }: Element): AsyncGenerator<Bytes, number> {
  if (size !== 1) throw new Unclean()
  const type = await source.take(1)
  if (![PICTURE, SOUND].includes(numberAt(type, 0, 1))) throw new Unclean()
  yield header
  yield type
  return type[0] === PICTURE ? 1 : 0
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
  yield* zeros(hidden.left)
  await source.skip(length)
}

function* zeros(count: number): Generator<Bytes> {
  for (let left = count; left > 0; left -= PIECE) yield new Uint8Array(Math.min(left, PIECE))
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
