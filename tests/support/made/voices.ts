import type { Bytes } from './bytes'
import { mp4 } from './mp4'
import { SPOKEN } from './sound'
import { webm } from './webm'

/** A short recording of every kind a phone makes. */
export const VOICES: Record<string, () => Bytes> = {
  'audio/webm': () => webm({ live: true, sound: true }),
  'audio/mp4': () => mp4({ brand: 'M4A ', tracks: ['soun'] }),
  'audio/ogg': () => SPOKEN['audio/ogg']({}),
  'audio/mpeg': () => SPOKEN['audio/mpeg']({}),
  'audio/wav': () => SPOKEN['audio/wav']({}),
}
