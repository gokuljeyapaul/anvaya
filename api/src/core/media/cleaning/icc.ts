import { bytesOf, joined, lettersOf, numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'

/** A colour profile says how a picture's colours look, and often on whose screen it was made. */
const HEADER = 128
const ROW = 12
const MOST_ROWS = 100
/** How each colour looks, how bright every step is, and tables from one colour to another. All of it numbers. */
const COLOURS = new Set(
  ['wtpt bkpt chad rXYZ gXYZ bXYZ rTRC gTRC bTRC kTRC cicp lumi gamt', 'A2B0 A2B1 A2B2 B2A0 B2A1 B2A2']
    .join(' ')
    .split(' '),
)
const NUMBERS = ['XYZ ', 'sf32', 'curv', 'para', 'mft1', 'mft2', 'mAB ', 'mBA ', 'cicp']
/** Of the header: its version and the kind of colours, the mark of every profile, then how to use it and in what light. */
const KEPT_IN_HEADER = [
  [8, 24],
  [36, 40],
  [64, 80],
] as const

/** The same colours in a profile of our own. Null when it can't be read, and then the picture is shown without one. */
export function cleanIcc(profile: Bytes): Bytes | null {
  try {
    return build(profile)
  } catch (error) {
    if (error instanceof Unclean) return null
    throw error
  }
}

function build(profile: Bytes): Bytes {
  if (textAt(profile, 36, 4) !== 'acsp') throw new Unclean()
  const colours = coloursIn(profile)
  if (colours.length === 0) throw new Unclean()
  const tags = [...namesFor(numberAt(profile, 8, 1)), ...colours]

  const rows: Bytes[] = []
  const contents: Bytes[] = []
  let at = HEADER + 4 + tags.length * ROW
  for (const [name, data] of tags) {
    const filled = joined([data, new Uint8Array((4 - (data.length % 4)) % 4)])
    rows.push(joined([lettersOf(name), bytesOf(at, 4), bytesOf(data.length, 4)]))
    contents.push(filled)
    at += filled.length
  }
  const header = new Uint8Array(HEADER)
  header.set(bytesOf(at, 4))
  for (const [from, to] of KEPT_IN_HEADER) header.set(part(profile, from, to), from)
  return joined([header, bytesOf(tags.length, 4), ...rows, ...contents])
}

function coloursIn(profile: Bytes): [string, Bytes][] {
  const count = numberAt(profile, HEADER, 4)
  if (count > MOST_ROWS) throw new Unclean()
  const rows = Array.from({ length: count }, (_, i) => HEADER + 4 + i * ROW)
  const colours = rows
    .filter((row) => COLOURS.has(textAt(profile, row, 4)))
    .map((row): [string, Bytes] => {
      const from = numberAt(profile, row + 4, 4)
      return [textAt(profile, row, 4), part(profile, from, from + numberAt(profile, row + 8, 4))]
    })
    .filter(([, data]) => NUMBERS.includes(textAt(data, 0, 4)))
  // Three colours often share one curve. More than that would let a small profile grow into a big one.
  if (colours.reduce((sum, [, data]) => sum + data.length, 0) > profile.length * 4) throw new Unclean()
  return colours
}

/** Every profile must have a name and an owner. These say nothing. */
function namesFor(version: number): [string, Bytes][] {
  const none = new Uint8Array(4)
  if (version >= 4) {
    const oneRecord = [bytesOf(1, 4), bytesOf(12, 4), lettersOf('enUS'), bytesOf(2, 4), bytesOf(28, 4)]
    const words = joined([lettersOf('mluc'), none, ...oneRecord, lettersOf('\0-')])
    return [
      ['desc', words],
      ['cprt', words],
    ]
  }
  return [
    ['desc', joined([lettersOf('desc'), none, bytesOf(2, 4), lettersOf('-\0'), new Uint8Array(78)])],
    ['cprt', joined([lettersOf('text'), none, lettersOf('-\0')])],
  ]
}
