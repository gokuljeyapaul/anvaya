import { LINE_CLOSED, LIVE } from '@anvaya/shared'
import type { Changes } from '@anvaya/shared'

const SECOND = 1000
/** Until the first answer has said how often. */
const ASK_AGAIN_SECONDS = 5
/** An answer that takes longer than this counts as none, or one lost on the way would stop everything. */
const PATIENCE_MS = 20 * SECOND
const LONGEST_PAUSE_MS = 60 * SECOND
/** A line that held for so long was a good one, so the next pause is short again. */
const HELD_MS = 10 * SECOND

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
  /** Whether changes ring by now, so that nobody else has to ask often. Not told while the screen is hidden. */
  rings: (is: boolean) => void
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

type Timer = ReturnType<typeof setTimeout> | undefined
interface OpenLine {
  hangUp: () => void
  /** Null until it is open. */
  openedAt: number | null
}

/**
 * Keeps an open screen true: it asks what has changed when it is rung, and now and then anyway, and takes away what is
 * gone. When it can't reach anybody for a minute, it covers what others shared, since any of that may be gone by now.
 */
export function createKeepUp(needs: KeepUpNeeds): KeepUp {
  const { ask, connect, drop, look, cover, uncover, rings, now, random } = needs
  let isAwake = false
  let since: string | undefined
  let everySeconds = ASK_AGAIN_SECONDS
  /** The last answer said that there is a live line to open. */
  let hasLive = false
  let isAsking = false
  let asksOnceMore = false
  /** When we last knew that we would hear of a change. Null before the first time. */
  let reachedAt: number | null = null
  let coveredAt: number | null = null
  let line: OpenLine | null = null
  let mayConnect = true
  let failed = 0
  let wasRung = false
  let nextAsk: Timer
  let nextLine: Timer
  let nextCover: Timer

  function wake(): void {
    const wasAsleep = !isAwake
    isAwake = true
    reachedAt ??= now()
    if (wasAsleep) coverIfOld()
    failed = 0
    clearTimeout(nextLine)
    nextLine = undefined
    void askNow()
    openLine()
  }

  function rest(): void {
    isAwake = false
    for (const timer of [nextAsk, nextLine, nextCover]) clearTimeout(timer)
    nextLine = undefined
    const old = line
    line = null
    old?.hangUp()
  }

  /** One at a time. Whatever rings meanwhile is asked for once more afterwards, however often it rang. */
  async function askNow(): Promise<void> {
    if (isAsking) {
      asksOnceMore = true
      return
    }
    isAsking = true
    clearTimeout(nextAsk)
    const began = now()
    try {
      take(await inTime(ask(since)), began)
    } catch {
      // Nobody was reached. It is tried again, and covered when that takes too long.
    }
    isAsking = false
    const isRung = asksOnceMore
    asksOnceMore = false
    if (!isAwake) return
    if (isRung) void askNow()
    else askLater()
  }

  function take(said: Changes, began: number): void {
    since = said.next
    everySeconds = said.askAgainInSeconds
    hasLive = said.live
    if (said.startAnew) drop('everything')
    else if (said.gone.length > 0) drop(said.gone)
    // One that was asked for before it was covered may be as old as what is under the cover.
    if (coveredAt !== null && began >= coveredAt) {
      coveredAt = null
      uncover()
    }
    if (said.startAnew || said.hasNew) look()
    if (!isAwake) return
    reached(began)
    openLine()
  }

  function askLater(): void {
    clearTimeout(nextAsk)
    if (!isAwake) return
    const isRung = hasLive && line !== null && line.openedAt !== null
    if (isRung !== wasRung) rings((wasRung = isRung))
    nextAsk = setTimeout(() => void askNow(), (isRung ? LIVE.askAnywayInSeconds : everySeconds) * SECOND)
  }

  function openLine(): void {
    if (!isAwake || !hasLive || !mayConnect || line !== null || nextLine !== undefined) return
    const mine: OpenLine = { hangUp: () => undefined, openedAt: null }
    line = mine
    const ifMine = (work: () => void) => () => {
      if (line === mine) work()
    }
    const on: OnLine = {
      opened: ifMine(() => {
        mine.openedAt = now()
        reached(now())
        // Something may have changed just before, when nobody could ring yet.
        void askNow()
      }),
      rang: ifMine(() => {
        reached(now())
        void askNow()
      }),
      answered: ifMine(() => {
        reached(now())
      }),
      closed: (code) => {
        if (line === mine) lineClosed(mine.openedAt, code)
      },
    }
    try {
      mine.hangUp = connect(on)
    } catch {
      // A phone that can't open any asks often instead.
      on.closed(LINE_CLOSED.again)
    }
  }

  function lineClosed(openedAt: number | null, code: number): void {
    line = null
    if (code === LINE_CLOSED.tooMuch) mayConnect = false
    failed = openedAt !== null && now() - openedAt >= HELD_MS ? 0 : failed + 1
    // Not all at the same moment, or every phone would come at once after we were away.
    const pause = Math.min(SECOND * 2 ** Math.max(failed - 1, 0), LONGEST_PAUSE_MS) * (0.75 + random() / 4)
    nextLine = setTimeout(() => {
      nextLine = undefined
      openLine()
    }, pause)
    if (code === LINE_CLOSED.signedOut) void askNow()
    // One that never opened changes nothing, and must not put off what is asked for next.
    else if (!isAsking && openedAt !== null) askLater()
  }

  function reached(at: number): void {
    reachedAt = Math.max(reachedAt ?? at, at)
    clearTimeout(nextCover)
    const left = reachedAt + LIVE.coverAfterSeconds * SECOND - now()
    nextCover = setTimeout(coverIfOld, Math.max(left, 0))
  }

  function coverIfOld(): void {
    if (!isAwake || coveredAt !== null || reachedAt === null) return
    if (now() - reachedAt < LIVE.coverAfterSeconds * SECOND) {
      reached(reachedAt)
      return
    }
    coveredAt = now()
    cover()
  }

  return { wake, rest }
}

function inTime<T>(answer: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('No answer came in time'))
    }, PATIENCE_MS)
    answer.then(resolve, reject).finally(() => {
      clearTimeout(timer)
    })
  })
}
