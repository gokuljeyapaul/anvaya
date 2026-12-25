import { wholeNumber } from './choices'
import type { Settings } from './choices'

/** A phone's picture is seldom more than 5 MB. Pictures are cleaned in memory, and a Worker has 128 MB of it. */
export const PICTURE_MAX_MB = 10
export const VOICE_MAX_MB = 50
export const VIDEO_MAX_MB = 50
/** What one person may send in a day, and keep in all. */
export const DAILY_FILES_MAX = 100
export const DAILY_MB_MAX = 500
export const TOTAL_MB_MAX = 2048

export function mediaLimitsIn(settings: Settings) {
  return {
    mediaPictureMaxMb: wholeNumber(settings, 'MEDIA_PICTURE_MAX_MB', PICTURE_MAX_MB, 1),
    mediaVoiceMaxMb: wholeNumber(settings, 'MEDIA_VOICE_MAX_MB', VOICE_MAX_MB, 1),
    mediaVideoMaxMb: wholeNumber(settings, 'MEDIA_VIDEO_MAX_MB', VIDEO_MAX_MB, 1),
    mediaDailyFilesMax: wholeNumber(settings, 'MEDIA_DAILY_FILES_MAX', DAILY_FILES_MAX, 1),
    mediaDailyMbMax: wholeNumber(settings, 'MEDIA_DAILY_MB_MAX', DAILY_MB_MAX, 1),
    mediaTotalMbMax: wholeNumber(settings, 'MEDIA_TOTAL_MB_MAX', TOTAL_MB_MAX, 1),
  }
}
