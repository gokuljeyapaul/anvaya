import { wholeNumber } from './choices'
import type { Settings } from './choices'

/** By post, a letter takes a day, one more for each of these distances begun, and never longer than this. */
export const KM_A_DAY = 1500
export const DAYS_MAX = 10

export function letterTimesIn(settings: Settings): { letterKmADay: number; letterDaysMax: number } {
  return {
    letterKmADay: wholeNumber(settings, 'LETTER_KM_A_DAY', KM_A_DAY, 1),
    letterDaysMax: wholeNumber(settings, 'LETTER_DAYS_MAX', DAYS_MAX, 1),
  }
}
