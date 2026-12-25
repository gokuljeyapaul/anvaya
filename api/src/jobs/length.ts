/** The longest recording that AI works on. */
const MOST_MINUTES = 30

/** What we counted, rounded up. Null when that couldn't be done. */
export type Seconds = number | null

export const WITHOUT_AI = ['too_long', 'unknown_length'] as const
/** The recording is kept, and plays. */
export type WithoutAi = (typeof WITHOUT_AI)[number]

/** Null when AI may work on it. What nobody can count is never guessed, because it is paid for by the minute. */
export function whyNoAi(seconds: Seconds): WithoutAi | null {
  if (seconds === null) return 'unknown_length'
  return seconds > MOST_MINUTES * 60 + 1 ? 'too_long' : null
}

/** Silence costs as much as talking, so a last word that comes early changes nothing. */
export const minutesToPay = (seconds: Seconds): number =>
  seconds === null ? MOST_MINUTES : Math.min(MOST_MINUTES, Math.max(1, Math.ceil(seconds / 60)))

/**
 * How much longer it was after all, by its last word. Somebody can still make a recording that plays for longer than we
 * count: with several frames of AAC packed as one, or with frames that change the speed. This way it works about once
 * for each share, and not all day.
 */
export const minutesNotPaid = (words: { endMs: number }[], seconds: Seconds): number =>
  Math.max(0, Math.ceil(words.reduce((last, { endMs }) => Math.max(last, endMs), 0) / 60_000) - minutesToPay(seconds))
