import { wholeNumber } from './choices'
import type { Settings } from './choices'

/** A phone's picture is seldom more than 5 MB. Pictures are cleaned in memory, and a Worker has 128 MB of it. */
export const PICTURE_MAX_MB = 10
export const VOICE_MAX_MB = 50
export const VIDEO_MAX_MB = 50

export function mediaLimitsIn(settings: Settings) {
  return {
    mediaPictureMaxMb: wholeNumber(settings, 'MEDIA_PICTURE_MAX_MB', PICTURE_MAX_MB, 1),
    mediaVoiceMaxMb: wholeNumber(settings, 'MEDIA_VOICE_MAX_MB', VOICE_MAX_MB, 1),
    mediaVideoMaxMb: wholeNumber(settings, 'MEDIA_VIDEO_MAX_MB', VIDEO_MAX_MB, 1),
  }
}
