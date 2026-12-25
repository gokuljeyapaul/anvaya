import { readAll, Unclean } from './bytes'
import type { Bytes, Upload } from './bytes'

/** Read at least this much at a time, so a file in many small pieces doesn't mean many small requests. */
const WINDOW = 1024 * 1024

export type Read = (from: number, to: number) => Promise<Bytes>

/** Keeps the last stretch it read, for the many small reads in a row. */
export function readerOf(file: Upload): Read {
  let [at, held]: [number, Bytes] = [0, new Uint8Array()]
  return async (from, to) => {
    if (to > file.size) throw new Unclean()
    if (from < at || to > at + held.length) {
      held = await readAll(await file.read(from, Math.min(file.size, Math.max(to, from + WINDOW))))
      at = from
      if (held.length < to - from) throw new Unclean()
    }
    return held.subarray(from - at, to - at)
  }
}
