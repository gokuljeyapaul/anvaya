import { bytesOf, joined, lettersOf, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'

/** An older kind of sound. It begins with three packets: about the sound, about who made it, and how it is packed. */
export const VORBIS = ['\x01vorbis', '\x03vorbis', '\x05vorbis'] as const
/** Nobody made it, and nothing is said about it. */
const NO_COMMENTS = joined([lettersOf(VORBIS[1]), new Uint8Array(8), Uint8Array.of(1)])

export const beginsWith = (packet: Bytes, name: string) =>
  packet.length >= name.length && textAt(packet, 0, name.length) === name

/** The three packets one after the other, as a WebM keeps them. The size of each but the last comes first. */
export function vorbisHead(head: Bytes): Bytes {
  if (head[0] !== 2) throw new Unclean()
  const sizes: number[] = []
  let at = 1
  while (sizes.length < 2) {
    let size = 0
    for (let more = 255; more === 255; at += 1) {
      more = head[at] ?? 0
      size += more
    }
    sizes.push(size)
  }
  const [about = 0, comments = 0] = sizes
  const packets = [head.subarray(at, at + about), head.subarray(at + about + comments)] as const
  if (about >= 255 || !beginsWith(packets[0], VORBIS[0]) || !beginsWith(packets[1], VORBIS[2])) throw new Unclean()
  return joined([Uint8Array.of(2, about, NO_COMMENTS.length), packets[0], NO_COMMENTS, packets[1]])
}

/** The same, but as long as it was. A decoder stops reading at the end of the comments. */
export function noVorbisComments(size: number): Bytes {
  if (size < NO_COMMENTS.length) throw new Unclean()
  return joined([NO_COMMENTS, new Uint8Array(size - NO_COMMENTS.length)])
}

export const noOpusTags = (size: number): Bytes => {
  if (size < 16) throw new Unclean()
  return joined([lettersOf('OpusTags'), bytesOf(0, 8), new Uint8Array(size - 16)])
}
