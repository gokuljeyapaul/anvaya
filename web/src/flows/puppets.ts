import type { Scene } from '@anvaya/shared'

/** About as fast as people tell a story. */
const WORD_MS = 400

/**
 * Which scene of a puppet show to show, or -1 without any. We only know at which word each begins, and a child gets no
 * transcript, so this goes by how much of the recording is over. `ofMs` is left out while its length isn't known.
 */
export function sceneAt(scenes: Pick<Scene, 'fromWord' | 'toWord'>[], atMs: number, ofMs?: number): number {
  const last = scenes.at(-1)
  if (!last) return -1
  const words = last.toWord + 1
  const word = ofMs === undefined ? atMs / WORD_MS : (atMs / ofMs) * words
  return Math.max(
    0,
    scenes.findLastIndex(({ fromWord }) => fromWord <= word),
  )
}
