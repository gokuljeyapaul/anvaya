import { numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'

const HEAD = 'OpusHead'
/** Up to here it says everything about one or two channels. */
const PLAIN_HEAD = 19
/** With more channels, a byte for each and two more say which is which. */
const MORE_CHANNELS = 2
/** How long a frame can be, in ms, by the three ways there are to pack sound. */
const [SPOKEN, MIXED, ANYTHING] = [
  [10, 20, 40, 60],
  [10, 20],
  [2.5, 5, 10, 20],
]

/** What a decoder needs to begin. Anything may be written behind it. */
export function opusHead(head: Bytes): Bytes {
  if (textAt(head, 0, HEAD.length) !== HEAD) throw new Unclean()
  const isPlain = numberAt(head, 18, 1) === 0
  return part(head, 0, isPlain ? PLAIN_HEAD : PLAIN_HEAD + MORE_CHANNELS + numberAt(head, 9, 1))
}

/** How long the sound in a packet lasts, in ms. Its first two bytes say it, and a decoder goes by them too. */
export function opusMs(packet: Bytes): number {
  const [first, second = 0] = packet
  if (first === undefined) return 0
  const way = first >> 3
  const lengths = way < 12 ? SPOKEN : way < 16 ? MIXED : ANYTHING
  const frames = [1, 2, 2, second & 0x3f][first & 3] ?? 0
  return frames * (lengths[way % lengths.length] ?? 0)
}
