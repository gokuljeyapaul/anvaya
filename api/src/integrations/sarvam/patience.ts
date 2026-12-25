import { HttpFailed } from '../http-failed'
import { AiFailed } from '../ports'

/** Cloudflare stops a background step after 15 minutes. This leaves time for the last request, and to save the answer. */
const LONGEST_MS = 10 * 60_000
/** Cloudflare may also count requests, so the pauses grow. */
const LONGER_EACH_TIME_MS = 1000
const LONGEST_PAUSE_MS = 20_000

/**
 * For a job that is already paid for: asking how it is going is free, so nothing passing makes us give up on it.
 * `ask` gives null while there is no answer yet. In the end the result is null too. All questions share one clock.
 */
export function createPatience(firstPauseMs: number) {
  const end = Date.now() + LONGEST_MS
  let pause = firstPauseMs

  return async function askUntil<T>(ask: () => Promise<T | null>): Promise<T | null> {
    for (;;) {
      const answer = await ask().catch(unlessRefused)
      if (answer !== null || Date.now() + pause > end) return answer
      const now = pause
      await new Promise((resolve) => setTimeout(resolve, now))
      pause = Math.min(pause + LONGER_EACH_TIME_MS, LONGEST_PAUSE_MS)
    }
  }
}

function unlessRefused(error: unknown): null {
  if (error instanceof HttpFailed) {
    // 409 means "not finished yet".
    if (error.status === 409 || error.status === 429 || error.status >= 500) return null
    // The question was refused, but the work was still paid for.
    throw new AiFailed(error.name, { charged: true, next: 'give_up' })
  }
  if (error instanceof Error && error.name === 'UnusableAnswer') throw error
  return null
}
