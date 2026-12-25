import type { MediaKind } from '@anvaya/shared'

const MB = 1024 * 1024
const PICTURES = ['image/jpeg', 'image/png', 'image/webp']
const VOICES = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav']
const TYPES: Record<MediaKind, string[]> = {
  picture: PICTURES,
  page: PICTURES,
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
  voice: VOICES,
}

/** The biggest file of each kind, in MB. */
export interface MediaLimits {
  picture: number
  voice: number
  video: number
}

export type Refusal = 'file_type_refused' | 'file_too_big'

export function mostBytes(limits: MediaLimits, kind: MediaKind): number {
  return limits[kind === 'page' ? 'picture' : kind] * MB
}

export function whyNot(
  limits: MediaLimits,
  { kind, contentType, bytes }: { kind: MediaKind; contentType: string; bytes: number },
): Refusal | null {
  if (!TYPES[kind].includes(contentType)) return 'file_type_refused'
  return bytes > mostBytes(limits, kind) ? 'file_too_big' : null
}

/** Most voices are kept exactly as they were said. A phone writes the place into an MP4, so that one is copied. */
export const needsCleaning = (contentType: string) => !VOICES.includes(contentType) || contentType === 'audio/mp4'
