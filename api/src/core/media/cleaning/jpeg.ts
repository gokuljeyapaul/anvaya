import { bytesOf, checkPixels, joined, keepOneMore, lettersOf, numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'
import { factsWith, orientationIn } from './exif'
import { cleanIcc } from './icc'

const [START, END, SCAN, COMMENT] = [0xd8, 0xd9, 0xda, 0xfe]
const JFIF_HEADER = 12
const ADOBE_HEADER = 12
const PROFILE = 'ICC_PROFILE\0'
/** A profile too long for one part is cut into several, each with its number and how many there are. */
const PROFILE_HEADER = PROFILE.length + 2
const MOST_IN_A_PART = 0xffff - 2 - PROFILE_HEADER

/** Copies the parts that make up the picture, and nothing else. The picture is never made again, so it stays as sharp. */
export function cleanJpeg(file: Bytes): Bytes {
  if (numberAt(file, 0, 2) !== 0xff00 + START) throw new Unclean()
  const kept = [part(file, 0, 2)]
  const seen = new Set<number>()
  const profile: Bytes[] = []
  let profileAt = 1
  let at = 2
  for (;;) {
    at = skipFilling(file, at)
    const marker = numberAt(file, at + 1, 1)
    if (marker === END) break
    const headerEnd = at + 2 + lengthAt(file, at + 2)
    const end = marker === SCAN ? endOfScan(file, headerEnd) : headerEnd
    const whole = part(file, at, end)
    if (isProfile(marker, whole)) {
      if (profile.length === 0) profileAt = kept.length
      profile.push(whole.subarray(4))
    }
    const clean = cleanPart(marker, whole)
    if (clean) {
      keepOneMore(kept, clean)
      seen.add(marker)
    }
    at = end
  }
  if (!seen.has(SCAN) || ![...seen].some(isFrame)) throw new Unclean()
  // Whatever follows the end is left behind. Phones hide whole films there.
  return joined([...kept.toSpliced(profileAt, 0, ...cleanProfile(profile)), Uint8Array.of(0xff, END)])
}

/** Any number of 0xFF may come before a marker. Gives back where the last of them is. */
function skipFilling(file: Bytes, from: number): number {
  if (numberAt(file, from, 1) !== 0xff) throw new Unclean()
  let at = from
  while (file[at + 1] === 0xff) at += 1
  return at
}

function lengthAt(file: Bytes, at: number): number {
  const length = numberAt(file, at, 2)
  if (length < 2) throw new Unclean()
  return length
}

/** In the picture itself, 0xFF is followed by zero or a restart marker. Anything else ends it. */
function endOfScan(file: Bytes, from: number): number {
  for (let at = file.indexOf(0xff, from); at !== -1; at = file.indexOf(0xff, at + 2)) {
    const next = numberAt(file, at + 1, 1)
    if (next !== 0 && (next < 0xd0 || next > 0xd7)) return at
  }
  throw new Unclean()
}

const isFrame = (marker: number) => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
const isApp = (marker: number) => marker >= 0xe0 && marker <= 0xef
/** Tables, frames, scans and restarts. */
const isPicture = (marker: number) =>
  marker >= 0xc0 && marker <= 0xdf && marker !== 0xc8 && (marker < 0xd0 || marker > 0xd8)

/** Null for a part to leave out. */
function cleanPart(marker: number, whole: Bytes): Bytes | null {
  if (isFrame(marker)) checkPixels(numberAt(whole, 7, 2), numberAt(whole, 5, 2))
  if (isPicture(marker)) return whole
  if (marker === COMMENT) return null
  if (!isApp(marker)) throw new Unclean()
  return cleanApp(marker, whole)
}

const isNamed = (data: Bytes, name: string) => data.length > name.length && textAt(data, 0, name.length) === name
const isProfile = (marker: number, whole: Bytes) => marker === 0xe2 && isNamed(whole.subarray(4), PROFILE)

/** None when a part of it is missing, or it can't be read. */
function cleanProfile(parts: Bytes[]): Bytes[] {
  const inOrder = parts.toSorted((a, b) => (a[PROFILE.length] ?? 0) - (b[PROFILE.length] ?? 0))
  if (inOrder.some((one, i) => one[PROFILE.length] !== i + 1 || one[PROFILE.length + 1] !== parts.length)) return []
  const clean = cleanIcc(joined(inOrder.map((one) => one.subarray(PROFILE_HEADER))))
  if (!clean) return []
  const count = Math.ceil(clean.length / MOST_IN_A_PART)
  return Array.from({ length: count }, (_, i) => {
    const content = clean.subarray(i * MOST_IN_A_PART, (i + 1) * MOST_IN_A_PART)
    return partWith(0xe2, lettersOf(PROFILE), Uint8Array.of(i + 1, count), content)
  })
}

function cleanApp(marker: number, whole: Bytes): Bytes | null {
  const data = whole.subarray(4)
  if (marker === 0xe0 && isNamed(data, 'JFIF\0')) {
    // Without the tiny copy it may carry.
    return partWith(marker, part(data, 0, JFIF_HEADER), Uint8Array.of(0, 0))
  }
  // How its colours are stored.
  if (marker === 0xee && isNamed(data, 'Adobe')) return partWith(marker, part(data, 0, ADOBE_HEADER))
  if (marker !== 0xe1 || !isNamed(data, 'Exif\0\0')) return null
  const orientation = orientationIn(data)
  return orientation === null ? null : partWith(marker, lettersOf('Exif\0\0'), factsWith(orientation))
}

function partWith(marker: number, ...content: Bytes[]): Bytes {
  const data = joined(content)
  return joined([Uint8Array.of(0xff, marker), bytesOf(data.length + 2, 2), data])
}
