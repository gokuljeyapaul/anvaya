import { join, number } from './bytes'
import type { Bytes } from './bytes'

const A_SECOND = 8000

/** Somebody speaking for this long, at 8,000 one-byte samples a second. `note` hides words beside the sound. */
export function wav(seconds: number, note = ''): Bytes {
  const sound = Uint8Array.from({ length: Math.round(seconds * A_SECOND) }, (_, i) => (i * 7 + (i >> 9)) % 251)
  const words = note.padEnd(note.length + (note.length % 2), ' ')
  const hidden =
    note === ''
      ? new Uint8Array()
      : join('LIST', number(words.length + 12, 4, true), 'INFOIART', number(words.length, 4, true), words)
  const body = join(
    'WAVEfmt ',
    number(16, 4, true),
    [1, 0, 1, 0],
    number(A_SECOND, 4, true),
    number(A_SECOND, 4, true),
    [1, 0, 8, 0],
    hidden,
    'data',
    number(sound.length, 4, true),
    sound,
  )
  return join('RIFF', number(body.length, 4, true), body)
}
