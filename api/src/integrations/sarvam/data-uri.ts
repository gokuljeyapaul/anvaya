import type { TemporaryPicture } from '../copies-port'

const CHUNK = 0x8000

/** A picture inside the request, so that no address of ours ever leaves. */
export function asDataUri({ bytes, contentType }: TemporaryPicture): string {
  const all = new Uint8Array(bytes)
  let text = ''
  for (let i = 0; i < all.length; i += CHUNK) text += String.fromCharCode(...all.subarray(i, i + CHUNK))
  return `data:${contentType};base64,${btoa(text)}`
}
