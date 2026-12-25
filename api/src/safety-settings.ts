import { wholeNumber } from './choices'
import type { Settings } from './choices'

export const SAFETY_DAILY_PAISE = 2500
export const SAFETY_PERSON_DAILY_PAISE = 500
export const SAFETY_WAIT_MS = 3000
/** Short at first. A story is an answer to a question. */
export const MESSAGE_MOST_SECONDS = 60
export const STORY_MOST_SECONDS = 300

/** What looking at what is shared may cost in a day. With 0, nothing could be shared at all. */
export const safetyLimitsIn = (settings: Settings) => ({
  safetyDailyLimitPaise: 100 * wholeNumber(settings, 'SAFETY_DAILY_LIMIT_INR', SAFETY_DAILY_PAISE / 100, 1),
  safetyPersonDailyPaise: 100 * wholeNumber(settings, 'SAFETY_PERSON_DAILY_INR', SAFETY_PERSON_DAILY_PAISE / 100, 1),
  messageMostSeconds: wholeNumber(settings, 'MESSAGE_MOST_SECONDS', MESSAGE_MOST_SECONDS, 1),
  storyMostSeconds: wholeNumber(settings, 'STORY_MOST_SECONDS', STORY_MOST_SECONDS, 1),
})

interface Limits {
  safetyDailyLimitPaise?: number
  safetyPersonDailyPaise?: number
  safetyWaitMs?: number
  messageMostSeconds?: number
  storyMostSeconds?: number
}

export const withSafetyLimits = <Rest extends Limits>(settings: Rest) => ({
  ...settings,
  safetyDailyLimitPaise: settings.safetyDailyLimitPaise ?? SAFETY_DAILY_PAISE,
  safetyPersonDailyPaise: settings.safetyPersonDailyPaise ?? SAFETY_PERSON_DAILY_PAISE,
  safetyWaitMs: settings.safetyWaitMs ?? SAFETY_WAIT_MS,
  messageMostSeconds: settings.messageMostSeconds ?? MESSAGE_MOST_SECONDS,
  storyMostSeconds: settings.storyMostSeconds ?? STORY_MOST_SECONDS,
})
