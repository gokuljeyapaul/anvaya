import { join, number, readNumber, readText } from './bytes'
import type { Bytes } from './bytes'
import { HIDDEN, RECORDED_AT } from './hidden'

const [SEGMENT, CLUSTER, CUES, TAGS, INFO, SEEK_HEAD] = [
  0x18538067, 0x1f43b675, 0x1c53bb6b, 0x1254c367, 0x1549a966, 0x114d9b74,
]
const [CUE_POINT, CUE_PLACES, CUE_CLUSTER, BLOCK] = [0xbb, 0xb7, 0xf1, 0xa3]
/** Said by a browser that is still recording and can't know yet. */
const UNKNOWN = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]

const idOf = (id: number) => number(id, Math.ceil(id.toString(16).length / 2))
export const opened = (id: number, ...data: Uint8Array[]) => join(idOf(id), UNKNOWN, ...data)
export const element = (id: number, ...data: (Uint8Array | string | number[])[]): Bytes => {
  const content = join(...data)
  return join(idOf(id), number(0x10000000 + content.length, 4), content)
}

/** `live` is how a phone's browser records: nothing knows its own size, and there is no index. */
export function webm({ live = false, sound = false } = {}): Bytes {
  const start = element(0x1a45dfa3, element(0x4282, 'webm'), element(0x4287, [4]), element(0x4285, [2]))
  const info = element(
    INFO,
    element(0x2ad7b1, number(1_000_000, 3)),
    element(0x4461, number(RECORDED_AT, 8)),
    element(0x7ba9, HIDDEN.comment),
    element(0x4d80, 'a recorder'),
    element(0x5741, 'a recorder'),
  )
  const kind = sound ? [element(0x83, [2]), element(0x86, 'A_OPUS')] : [element(0x83, [1]), element(0x86, 'V_VP8')]
  const tracks = element(0x1654ae6b, element(0xae, element(0xd7, [1]), element(0x73c5, [1]), ...kind))
  const said = (name: string, value: string) => element(0x67c8, element(0x45a3, name), element(0x4487, value))
  const tags = element(
    TAGS,
    element(0x7373, said('LOCATION', HIDDEN.place), said('ARTIST', HIDDEN.author), said('MODEL', HIDDEN.device)),
  )
  // The first letter of a piece of sound says how long it lasts.
  const pieces = sound ? ['people talking', 'plates and cups'] : ['some moving pictures', 'and some more']
  const clusters = pieces.map((frame, i) => {
    const content = [element(0xe7, [i]), element(BLOCK, [0x81, 0, 0, 0x80], frame)]
    return live ? opened(CLUSTER, ...content) : element(CLUSTER, ...content)
  })
  if (live) return join(start, opened(SEGMENT, info, tracks, tags, ...clusters))

  const seekTo = (id: number, at: number) => element(0x4dbb, element(0x53ab, idOf(id)), element(0x53ac, number(at, 4)))
  const seeks = (tagsAt: number, cuesAt: number) => element(SEEK_HEAD, seekTo(TAGS, tagsAt), seekTo(CUES, cuesAt))
  const tagsAt = seeks(0, 0).length + info.length + tracks.length
  let at = tagsAt + tags.length
  const cues = clusters.map((cluster, i) => {
    const point = element(
      CUE_POINT,
      element(0xb3, [i]),
      element(CUE_PLACES, element(0xf7, [1]), element(CUE_CLUSTER, number(at, 4))),
    )
    at += cluster.length
    return point
  })
  return join(start, element(SEGMENT, seeks(tagsAt, at), info, tracks, tags, ...clusters, element(CUES, ...cues)))
}

const OPENS = [SEGMENT, CLUSTER, CUES, CUE_POINT, CUE_PLACES]
export interface Clip {
  /** Every piece of sound or picture, in order. */
  blocks: string[]
  /** Whether the index still leads to the pieces it promises. */
  indexed: boolean
}

export function readWebm(file: Uint8Array): Clip {
  const blocks: string[] = []
  const places: number[] = []
  let segment = 0
  const read = (from: number, to: number): void => {
    for (let at = from; at < to;) {
      const idSize = Math.clz32(readNumber(file, at, 1)) - 23
      const id = readNumber(file, at, idSize)
      const first = readNumber(file, at + idSize, 1)
      const width = Math.clz32(first) - 23
      // The first byte also says how long the size is. Taken out first, or eight bytes are too many to count exactly.
      const size = (first - 2 ** (8 - width)) * 256 ** (width - 1) + readNumber(file, at + idSize + 1, width - 1)
      const start = at + idSize + width
      // Something still open lasts until the end. A new piece inside it is found all the same.
      const end = size >= 2 ** (7 * width) - 1 ? to : start + size
      if (end > to) throw new Error(`An element at byte ${String(at)} is longer than its file`)
      if (id === SEGMENT) segment = start
      if (id === BLOCK) blocks.push(readText(file.subarray(start + 4, end)))
      if (id === CUE_CLUSTER) places.push(readNumber(file, start, end - start))
      if (OPENS.includes(id)) read(start, end)
      at = end
    }
  }
  read(0, file.length)
  return { blocks, indexed: places.every((place) => readNumber(file, segment + place, 4) === CLUSTER) }
}

export const RECORDED = readWebm(webm()).blocks
