import { join, number, readNumber, readText, text } from './bytes'
import type { Bytes } from './bytes'
import { HIDDEN } from './hidden'

/** Numbers only: how red, green and blue look, and how bright each step is. */
const COLOURS = ['wtpt', 'rXYZ', 'gXYZ', 'bXYZ', 'rTRC', 'gTRC', 'bTRC', 'chad']
const HEADER = 128
const xyz = (...values: number[]) => join('XYZ ', number(0, 4), ...values.map((value) => number(value, 4)))
const curve = join('para', number(0, 4), number(0, 4), number(0x26666, 4))
const wide = (words: string) => join(...Array.from(words, (letter) => [0, letter.charCodeAt(0)]))
/** Words in a language, two bytes a letter. */
const words = (said: string) =>
  join('mluc', number(0, 4), number(1, 4), number(12, 4), 'enUS', number(said.length * 2, 4), number(28, 4), wide(said))
const padded = (data: Bytes) => join(data, new Uint8Array((4 - (data.length % 4)) % 4))

/** How a phone's screen shows colours, with everything else a phone or a person may write beside that. */
export function icc(): Bytes {
  const tags: [string, Bytes][] = [
    ['desc', words(`Screen of ${HIDDEN.device}`)],
    ['cprt', join('text', number(0, 4), HIDDEN.author, [0])],
    ['dmdd', words(HIDDEN.device)],
    ['wtpt', xyz(0xf6d5, 0x10000, 0xd32c)],
    ['rXYZ', xyz(0x83df, 0x3dbf, 0xffffffbb)],
    ['gXYZ', xyz(0x4abf, 0xb137, 0xab9)],
    ['bXYZ', xyz(0x2838, 0x110b, 0xc8b9)],
    ['rTRC', curve],
    ['gTRC', curve],
    ['bTRC', curve],
    [
      'chad',
      join('sf32', number(0, 4), ...[0x10c42, 0x5de, 0xfffff326].map((one) => number(one, 4)), new Uint8Array(24)),
    ],
    ['note', join('text', number(0, 4), HIDDEN.place, [0])],
  ]
  // Between the table and the first tag there may be anything.
  const gap = padded(text(HIDDEN.comment))
  let at = HEADER + 4 + tags.length * 12 + gap.length
  const rows: Bytes[] = []
  const contents: Bytes[] = []
  for (const [name, data] of tags) {
    rows.push(join(name, number(at, 4), number(data.length, 4)))
    contents.push(padded(data))
    at += padded(data).length
  }
  const header = join(
    number(at, 4),
    'appl',
    number(0x04000000, 4),
    'mntrRGB XYZ ',
    ...[2026, 12, 25, 6, 30, 0].map((one) => number(one, 2)),
    'acsp',
    'APPL',
    number(0, 4),
    'PaatPho7',
    new Uint8Array(12),
    number(0xf6d6, 4),
    number(0x10000, 4),
    number(0xd32d, 4),
    'Kama',
    new Uint8Array(44),
  )
  return join(header, number(tags.length, 4), ...rows, gap, ...contents)
}

export interface Profile {
  /** What decides how the picture looks, by name. */
  colours: Record<string, string>
  /** What it still says about a person, a device or a time. */
  telling: string[]
}

/** Reads a profile as a viewer would. Throws when it is not whole. */
export function readIcc(profile: Uint8Array): Profile {
  if (readText(profile.subarray(36, 40)) !== 'acsp') throw new Error('Not a colour profile')
  if (readNumber(profile, 0, 4) !== profile.length) throw new Error('Wrong about its own size')
  const colours: Profile['colours'] = {}
  const rows = readNumber(profile, HEADER, 4)
  for (let row = 0; row < rows; row += 1) {
    const at = HEADER + 4 + row * 12
    const name = readText(profile.subarray(at, at + 4))
    const [from, size] = [readNumber(profile, at + 4, 4), readNumber(profile, at + 8, 4)]
    if (from + size > profile.length) throw new Error('A tag stops too soon')
    if (COLOURS.includes(name)) colours[name] = readText(profile.subarray(from, from + size))
  }
  const all = readText(profile)
  const said = [HIDDEN.device, HIDDEN.author, HIDDEN.place, HIDDEN.comment, 'PaatPho7', 'Kama']
  const telling = said.filter((one) => all.includes(one) || all.includes(readText(wide(one))))
  if (readNumber(profile, 24, 6) !== 0) telling.push('when it was made')
  return { colours, telling }
}
