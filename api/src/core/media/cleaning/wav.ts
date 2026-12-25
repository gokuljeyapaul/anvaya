import { bytesOf, joined, lettersOf, numberAt, part, textAt, Unclean } from './bytes'
import type { Bytes } from './bytes'

const PLAIN_SOUND = 1

/** Copies the sound under a new header of our own. Whatever else a recorder wrote is left out. */
export function cleanWav(file: Bytes, seconds: { least: number; most: number }): Bytes {
  const { format, sound } = chunksOf(file)
  const [channels, rate, bits] = [
    numberAt(format, 2, 2, true),
    numberAt(format, 4, 4, true),
    numberAt(format, 14, 2, true),
  ]
  const isKnown = [1, 2].includes(channels) && rate >= 8000 && rate <= 96_000 && [8, 16, 24].includes(bits)
  if (numberAt(format, 0, 2, true) !== PLAIN_SOUND || !isKnown) throw new Unclean()

  // Worked out here, because a header can say anything.
  const frame = (channels * bits) / 8
  const kept = part(sound, 0, sound.length - (sound.length % frame))
  const lasts = kept.length / (rate * frame)
  if (lasts < seconds.least || lasts > seconds.most) throw new Unclean()

  const body = [
    lettersOf('WAVEfmt '),
    bytesOf(16, 4, true),
    bytesOf(PLAIN_SOUND, 2, true),
    bytesOf(channels, 2, true),
    bytesOf(rate, 4, true),
    bytesOf(rate * frame, 4, true),
    bytesOf(frame, 2, true),
    bytesOf(bits, 2, true),
    lettersOf('data'),
    bytesOf(kept.length, 4, true),
    kept,
    new Uint8Array(kept.length % 2),
  ]
  return joined([lettersOf('RIFF'), bytesOf(joined(body).length, 4, true), ...body])
}

/** The first of each. */
function chunksOf(file: Bytes): { format: Bytes; sound: Bytes } {
  let format: Bytes | null = null
  for (let at = 12; at + 8 <= file.length;) {
    const type = textAt(file, at, 4)
    const size = numberAt(file, at + 4, 4, true)
    // A recorder that writes as it goes can't know the size yet, and claims a huge one.
    if (type === 'data' && format) return { format, sound: part(file, at + 8, Math.min(at + 8 + size, file.length)) }
    if (type === 'fmt ') format = part(file, at + 8, at + 8 + size)
    at += 8 + size + (size % 2)
  }
  throw new Unclean()
}
