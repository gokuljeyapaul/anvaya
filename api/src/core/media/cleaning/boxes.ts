import { lettersOf, numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { zeros } from './changes'
import type { Change } from './changes'

/** MP4 and QuickTime files are boxes, some with more boxes inside. */
export interface Box {
  type: string
  /** Where its type is written, where its content begins, and where it ends. */
  typeAt: number
  start: number
  end: number
}

/** Side by side. No real film comes close. */
const MOST_BOXES = 100
const FREE = lettersOf('free')
export const HEADER = 16

/** `head` holds the box's first bytes, up to 16 of them. `at` is where they are, and `end` how far the box may go. */
export function boxIn(head: Bytes, at: number, end: number): Box {
  const small = numberAt(head, 0, 4)
  const isLong = small === 1
  const header = isLong ? 16 : 8
  const size = isLong ? numberAt(head, 8, 8) : small
  if (size < header || at + size > end) throw new Unclean()
  return { type: textAt(head, 4, 4), typeAt: at + 4, start: at + header, end: at + size }
}

/** Every box side by side between two places. */
export function boxesIn(bytes: Bytes, from: number, to: number): Box[] {
  const boxes: Box[] = []
  for (let at = from; at < to;) {
    // QuickTime may end a list with a few zeros.
    if (to - at < 8 && part(bytes, at, to).every((byte) => byte === 0)) break
    if (boxes.length === MOST_BOXES) throw new Unclean()
    const box = boxIn(part(bytes, at, Math.min(at + HEADER, to)), at, to)
    boxes.push(box)
    at = box.end
  }
  return boxes
}

/** Players skip a box called "free". It keeps its size, so nothing behind it moves. */
export function hide({ typeAt, start, end }: Box): Change[] {
  return [{ from: typeAt, to: typeAt + 4, bytes: FREE }, zeros(start, end)]
}

/** What to do with each kind of box. One that isn't listed is hidden. Only `many` may be opened more than once. */
export type Rule = 'keep' | { open: Rules; many?: true } | ((bytes: Bytes, box: Box) => Change[])
export type Rules = Partial<Record<string, Rule>>

/** Goes only as deep as the rules do. */
export function applyRules(bytes: Bytes, boxes: Box[], rules: Rules): Change[] {
  const opened = new Set<string>()
  return boxes.flatMap((box) => {
    const rule = rules[box.type]
    if (!rule) return hide(box)
    if (rule === 'keep') return []
    if (typeof rule === 'function') return rule(bytes, box)
    if (opened.has(box.type) && !rule.many) throw new Unclean()
    opened.add(box.type)
    return applyRules(bytes, boxesIn(bytes, box.start, box.end), rule.open)
  })
}
