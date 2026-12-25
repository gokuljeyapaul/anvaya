import { bytesOf, joined, lettersOf, numberAt, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'

const ORIENTATION = 0x0112
const SHORT = 3

/** Which way up a picture is, from what the camera wrote. Null when it doesn't say, or makes no sense. */
export function orientationIn(facts: Bytes): number | null {
  try {
    return find(facts.subarray(textAt(facts, 0, 6) === 'Exif\0\0' ? 6 : 0))
  } catch (error) {
    if (error instanceof Unclean) return null
    throw error
  }
}

/** Only the first table is read. The others hold the place, the camera and a tiny copy. */
function find(facts: Bytes): number | null {
  const order = textAt(facts, 0, 2)
  if (order !== 'II' && order !== 'MM') return null
  const little = order === 'II'
  const table = numberAt(facts, 4, 4, little)
  const rows = numberAt(facts, table, 2, little)
  for (let row = table + 2; row < table + 2 + rows * 12; row += 12) {
    if (numberAt(facts, row, 2, little) !== ORIENTATION) continue
    const value = numberAt(facts, row + 8, 2, little)
    return numberAt(facts, row + 2, 2, little) === SHORT && value >= 1 && value <= 8 ? value : null
  }
  return null
}

/** A new table with this one fact in it. */
export function factsWith(orientation: number): Bytes {
  return joined([
    lettersOf('MM\0*'),
    bytesOf(8, 4),
    bytesOf(1, 2),
    bytesOf(ORIENTATION, 2),
    bytesOf(SHORT, 2),
    bytesOf(1, 4),
    bytesOf(orientation, 2),
    bytesOf(0, 6),
  ])
}
