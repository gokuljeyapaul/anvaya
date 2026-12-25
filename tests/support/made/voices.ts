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

const sending = (contentType: 'audio/webm' | 'audio/mp4') => ({
  contentType,
  bytes: VOICES[contentType]?.().length ?? 0,
})
/** What a phone says before it sends one of these. */
export const WEBM = sending('audio/webm')
export const M4A = sending('audio/mp4')
