import { isTooLong } from './money'
import type { Thing } from './things'

/** How long a recording or film may be, in seconds. A message is a post, a letter, a question or a reply. */
export interface MostSeconds {
  messageMostSeconds: number
  storyMostSeconds: number
}

/** Phones count a little differently. */
const GRACE = 2

/** `minutes` is the longest whose check can be paid. */
export function createLengths({ messageMostSeconds, storyMostSeconds }: MostSeconds, minutes: number) {
  return {
    /** Refused before it is saved. Never a story: the phone may hold the only copy of it. */
    isRefused({ kind, isStory, files }: Thing): boolean {
      if (isStory) return false
      return files.some(({ seconds }) => {
        const isLongMessage = kind !== 'memory' && (seconds ?? 0) > messageMostSeconds + GRACE
        // A question or a reply can wait for a day with more money.
        return isLongMessage || (kind !== 'turn' && isTooLong(seconds, minutes))
      })
    },
    /** Kept, and closed until longer ones are allowed. */
    isLongStory: ({ isStory, files }: Thing): boolean =>
      isStory && files.some(({ seconds }) => (seconds ?? 0) > storyMostSeconds + GRACE),
  }
}
