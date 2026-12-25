import { jpeg, readJpeg } from './jpeg'
import { png, readPng } from './png'
import { readWebp, webp } from './webp'

export interface Picture {
  /** Everything that decides how it looks, byte for byte. */
  pixels: Uint8Array
  /** What says how its colours are shown. Without these it looks wrong. */
  colours: string[]
  /** How its colours look, as `readIcc` reads it. */
  profile: Uint8Array | null
  exif: Uint8Array | null
  /** Parts that hold words or a time. */
  words: string[]
  /** Bytes after the picture has ended. */
  rest: number
}

export const PICTURES = [
  { contentType: 'image/jpeg', make: jpeg, read: readJpeg },
  { contentType: 'image/png', make: png, read: readPng },
  { contentType: 'image/webp', make: webp, read: readWebp },
] as const
