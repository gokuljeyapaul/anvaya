import type { Scene } from '@anvaya/shared'

/** About as fast as people tell a story. */
const WORD_MS = 400

type Timed = Pick<Scene, 'fromWord' | 'toWord'> & { startMs?: number | undefined }

/**
 * Which scene of a puppet show to show, or -1 without any. The first one is on the stage before its time. Where no time
 * is known, this goes by how much of the recording is over, and `ofMs` is left out while its length isn't known.
 */
export function sceneAt(scenes: Timed[], atMs: number, ofMs?: number): number {
  const last = scenes.at(-1)
  if (!last) return -1
  if (scenes.every(({ startMs }) => startMs !== undefined)) {
    return Math.max(
      0,
      scenes.findLastIndex(({ startMs = 0 }) => startMs <= atMs),
    )
  }
  const words = last.toWord + 1
  const word = ofMs === undefined ? atMs / WORD_MS : (atMs / ofMs) * words
  return Math.max(
    0,
    scenes.findLastIndex(({ fromWord }) => fromWord <= word),
  )
}
