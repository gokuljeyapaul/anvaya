import { join, number } from './bytes'
import type { Bytes } from './bytes'
import { mp4 } from './mp4'
import { webm } from './webm'

const SOUND = Array.from({ length: 200 }, (_, i) => (i * 7) % 256)

/** A short recording of every kind a phone makes. */
export const VOICES: Record<string, () => Bytes> = {
  'audio/webm': () => webm({ live: true, sound: true }),
  'audio/mp4': () => mp4({ brand: 'M4A ', tracks: ['soun'] }),
  'audio/ogg': () => join('OggS', [0, 2], new Uint8Array(20), [1, 19], 'OpusHead', SOUND),
  'audio/mpeg': () => join('ID3', [4, 0, 0, 0, 0, 0, 0], [0xff, 0xfb, 0x90, 0x64], SOUND),
  'audio/wav': () =>
    join(
      'RIFF',
      number(236, 4, true),
      'WAVEfmt ',
      number(16, 4, true),
      [1, 0, 1, 0],
      number(8000, 4, true),
      number(8000, 4, true),
      [1, 0, 8, 0],
      'data',
      number(200, 4, true),
      SOUND,
    ),
}
