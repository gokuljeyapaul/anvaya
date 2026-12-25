import type { MediaKind } from '@anvaya/shared'

export const MB = 1024 * 1024
const PICTURES = ['image/jpeg', 'image/png', 'image/webp']
const VOICES = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav']
const TYPES: Record<MediaKind, string[]> = {
  picture: PICTURES,
  page: PICTURES,
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
  voice: VOICES,
  voice_sample: ['audio/wav'],
}
/** 15 seconds, as big as any phone makes them. */
const SAMPLE_MAX_MB = 5

/** The biggest file of each kind, and how much one person may send, in MB. */
export interface MediaLimits {
  picture: number
  voice: number
  video: number
  dailyFiles: number
  /** What they say to the helper. More than that are files like any other. */
  dailyClips: number
  dailyMb: number
  totalMb: number
}

export type Refusal = 'file_type_refused' | 'file_too_big'

export function mostBytes(limits: MediaLimits, kind: MediaKind): number {
  if (kind === 'voice_sample') return SAMPLE_MAX_MB * MB
  return limits[kind === 'page' ? 'picture' : kind] * MB
}

export function whyNot(
  limits: MediaLimits,
  { kind, contentType, bytes }: { kind: MediaKind; contentType: string; bytes: number },
): Refusal | null {
  if (!TYPES[kind].includes(contentType)) return 'file_type_refused'
  return bytes > mostBytes(limits, kind) ? 'file_too_big' : null
}
