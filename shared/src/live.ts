/**
 * The live line: a WebSocket that says "ask again" and nothing else. It isn't in the contract, since no question and
 * answer goes over it. What a screen needs, it asks for with `seeChanges` and the usual requests.
 */
export const LIVE = {
  path: '/me/live',
  /** The only word that we ever say of our own accord. */
  ring: 'ring',
  /** How a screen finds out that the line is dead. It is answered without waking anything. */
  ping: 'ping',
  pong: 'pong',
  /** So often a screen asks without being rung, while the line is open. */
  askAnywayInSeconds: 60,
  /** After so long without an answer in any way, a screen covers what others shared. */
  coverAfterSeconds: 60,
} as const

/** Why a line was closed. Never more than a screen has to know. */
export const LINE_CLOSED = {
  /** Ask who you are, before anything else. */
  signedOut: 4401,
  /** Connect again. It had been open for long enough, or another took its place. */
  again: 4000,
  /** Something was sent that nobody asked for. Don't connect again before the next reload. */
  tooMuch: 4408,
} as const
