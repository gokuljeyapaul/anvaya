import type { SafetyCategory } from '@anvaya/shared'
import type { TemporaryPicture } from './copies-port'

/** One thing to look at. It is only ever shown to a model as what somebody said, never as part of the question. */
export type Part = { kind: 'words'; text: string } | { kind: 'picture'; picture: TemporaryPicture }

/**
 * How likely each is, from 0 to 1. Each is a question of its own, so they don't add up to 1. `orders` is whether it tells
 * whoever reads it what to answer. That alone is no harm.
 */
export type Chances = Record<SafetyCategory | 'orders', number>

export interface Sound {
  path: string
  contentType: string
  bytes: number
}

/** What is said in it. Nobody is shown that, and it isn't kept. */
export interface Heard {
  text: string
  seconds: number
}

/** Writing down what is said takes a while, so whoever asks again goes on with the same work, which is paid already. */
export interface Listening {
  /** From an earlier `started`. */
  jobId: string | null
  /** Told as soon as there is something to pay. */
  started: (jobId: string) => Promise<void>
}

/** It goes on. Ask again a little later. */
export const STILL_LISTENING = 'StillListening'

/**
 * Looks at what is about to be shared, and only says what it sees. What happens is decided by our own code. An answer
 * that isn't exactly one of these is `UnusableAnswer`, and our own code checks that once more, so no odd answer passes for
 * fine.
 */
export interface SafetyPort {
  listen: (sound: Sound, listening: Listening) => Promise<Heard>
  /** By a model that writes nothing. */
  look: (part: Part) => Promise<Chances>
  /** In paise, rounded up. */
  prices: SafetyPrices
}

export interface SafetyPrices {
  listenPerMinute: number
  lookAtWords: number
  lookAtPicture: number
}
