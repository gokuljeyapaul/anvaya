import type { Changes } from '@anvaya/shared'

/** What the live line can tell a screen. */
export interface OnLine {
  opened: () => void
  rang: () => void
  /** The other end has answered, so the line isn't dead. */
  answered: () => void
  closed: (code: number) => void
}
export interface KeepUpNeeds {
  /** `seeChanges`. It throws when nobody could be reached. */
  ask: (since: string | undefined) => Promise<Changes>
  /** Opens the live line, and gives back how to close it. Only after an answer has said that there is one. */
  connect: (on: OnLine) => () => void
  /** Takes these away at once, or everything that others shared. */
  drop: (gone: Changes['gone'] | 'everything') => void
  /** Asks again for what the screen shows. */
  look: () => void
  /** Hides what others shared until `uncover`. What is playing may come to its end. */
  cover: () => void
  uncover: () => void
  now: () => number
  /** Between 0 and 1. */
  random: () => number
}
export interface KeepUp {
  /** Also when the screen comes back to the front, or the phone is online again. */
  wake: () => void
  /** The screen is hidden. Nothing is asked, and the line is closed. */
  rest: () => void
}

/** Keeps an open screen true. NOT BUILT: it does nothing yet. */
export function createKeepUp(_needs: KeepUpNeeds): KeepUp {
  return { wake: () => undefined, rest: () => undefined }
}
