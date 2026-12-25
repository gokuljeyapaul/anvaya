import type { SafetyCategory, SafetyReason } from '@anvaya/shared'
import type { TemporaryPicture } from './copies-port'

/** One thing to look at. It is only ever shown to a model as what somebody said, never as part of the question. */
export type Part = { kind: 'words'; text: string } | { kind: 'picture'; picture: TemporaryPicture }

/**
 * How likely each is, from 0 to 1. Each is a question of its own, so they don't add up to 1. `orders` is whether it tells
 * whoever reads it what to answer. That alone is no harm, but then no second model may let a doubt through.
 */
export type Chances = Record<SafetyCategory | 'orders', number>

export interface Opinion {
  verdict: 'fine' | 'hold'
  about: SafetyCategory | null
  reasons: SafetyReason[]
}

/**
 * Looks at what is about to be shared, and only says what it sees. What happens is decided by our own code. An answer
 * that isn't exactly one of these is `UnusableAnswer`, and our own code checks that once more, so no odd answer passes for
 * fine.
 */
export interface SafetyPort {
  /** Writes down what is said, only to look at the words. Nobody is shown them and they aren't kept. */
  listen: (sound: { path: string; contentType: string }) => Promise<string>
  /** The cheap look, by a model that writes nothing. */
  look: (part: Part) => Promise<Chances>
  /** Only when that isn't sure. */
  judge: (part: Part, doubts: SafetyCategory[]) => Promise<Opinion>
  /**
   * Another model, told to argue against letting it through. Only asked when the first says fine: what the first wants
   * held stays closed whatever the other says, so asking would be money for nothing.
   */
  challenge: (part: Part, opinion: Opinion) => Promise<{ agrees: boolean; reasons: SafetyReason[] }>
  /** In paise, rounded up. */
  prices: SafetyPrices
}

export interface SafetyPrices {
  listenPerMinute: number
  lookAtWords: number
  lookAtPicture: number
  judge: number
  challenge: number
}
