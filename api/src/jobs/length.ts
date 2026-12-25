/** The longest recording that AI works on. A longer one is kept, and plays. Less than a second more isn't longer. */
const MOST_MINUTES = 30

/** What we counted. Null when that couldn't be done. */
export type Seconds = number | null

export const isTooLong = (seconds: Seconds): boolean => seconds !== null && Math.floor(seconds) > MOST_MINUTES * 60

/**
 * As much as it may cost at most, when nobody can say how long it is. It isn't corrected by the last word later, because
 * silence costs as much as talking.
 */
export const minutesToPay = (seconds: Seconds): number =>
  seconds === null ? MOST_MINUTES : Math.min(MOST_MINUTES, Math.max(1, Math.ceil(seconds / 60)))
