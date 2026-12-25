import { bytesOf, joined, lettersOf, numberAt, textAt, Unclean } from './bytes'
import type { Bytes, Upload } from './bytes'
import { readerOf } from './window'

const PLAIN_SOUND = 1
const MOST_CHUNKS = 100
/** Said of the sound: how it was made, how many channels, how often a second, and how exactly. */
const FORMAT = 16

export interface Wav {
  /** A header of our own. Whatever else a recorder wrote is left out. */
  header: Bytes
  /** Where the sound itself is. */
  from: number
  to: number
  ms: number
}

export async function planWav(file: Upload): Promise<Wav> {
  const { format, from, to } = await findSound(file)
  const [channels, rate, bits] = [
    numberAt(format, 2, 2, true),
    numberAt(format, 4, 4, true),
    numberAt(format, 14, 2, true),
  ]
  const isKnown = [1, 2].includes(channels) && rate >= 1000 && rate <= 96_000 && [8, 16, 24].includes(bits)
  if (numberAt(format, 0, 2, true) !== PLAIN_SOUND || !isKnown) throw new Unclean()

  // Worked out here, because a header can say anything.
  const frame = (channels * bits) / 8
  const size = to - from - ((to - from) % frame)
  if (size === 0) throw new Unclean()
  const about = [
    lettersOf('WAVEfmt '),
    bytesOf(FORMAT, 4, true),
    bytesOf(PLAIN_SOUND, 2, true),
    bytesOf(channels, 2, true),
    bytesOf(rate, 4, true),
    bytesOf(rate * frame, 4, true),
    bytesOf(frame, 2, true),
    bytesOf(bits, 2, true),
    lettersOf('data'),
    bytesOf(size, 4, true),
  ]
  const all = joined(about).length + size + (size % 2)
  const header = joined([lettersOf('RIFF'), bytesOf(all, 4, true), ...about])
  return { header, from, to: from + size, ms: (size * 1000) / (rate * frame) }
}

/** The first of each. */
async function findSound(file: Upload): Promise<{ format: Bytes; from: number; to: number }> {
  const read = readerOf(file)
  let format: Bytes | null = null
  let at = 12
  for (let count = 0; count < MOST_CHUNKS && at + 8 <= file.size; count += 1) {
    const head = await read(at, at + 8)
    const [type, size] = [textAt(head, 0, 4), numberAt(head, 4, 4, true)]
    // A recorder that writes as it goes can't know the size yet, and claims a huge one.
    if (type === 'data' && format) return { format, from: at + 8, to: Math.min(at + 8 + size, file.size) }
    if (type === 'fmt ') format = (await read(at + 8, at + 8 + FORMAT)).slice()
    at += 8 + size + (size % 2)
  }
  throw new Unclean()
}
