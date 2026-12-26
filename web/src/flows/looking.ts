/** How a flow is kept true while it is open. The one live line of the page tells every flow that has this: see `true-page.ts`. */
export interface Kept {
  /** Ask again, without disturbing anybody. With `isLess`, something was taken away, so the old may not stay unasked. */
  look: (isLess: boolean) => void
  /** Nobody could be reached for a minute, so what others shared may be gone by now. What plays may come to its end. */
  cover: () => void
  /** There is an answer again. */
  uncover: () => void
  /** Whether changes ring. Then a flow needn't ask so often by itself. */
  rings: (is: boolean) => void
}

/** Of a flow with a list of what others shared, which says what is new. */
export interface KeptList extends Kept {
  /** They have opened or heard something, maybe beside this list. */
  seen: () => void
}
export const asList = (kept: Kept): KeptList => ({
  ...kept,
  seen() {
    kept.look(false)
  },
})

/** As often as a flow asks by itself for what others do, when nothing rings. */
const NEWS_MS = 10_000
const RUNG_MS = 60_000
const TRY_AGAIN_MS = 10_000

interface LookingNeeds {
  /** Asks and shows. `isLatest` says whether its answer still counts. Gives back whether there was one. */
  ask: (isLatest: () => boolean) => Promise<boolean>
  /** In how long to ask again by itself. */
  wait: () => number | undefined
  /** It is over, such as when it is gone or they are signed out. Then nothing asks by itself. */
  isOver: () => boolean
  isShown: () => boolean
  /** Shows that it is loading. */
  hide: () => void
}

export interface Looking {
  /** Whatever was under way no longer counts. */
  now: () => Promise<void>
  stop: () => void
  /** What is shown may stay when nobody can be reached. */
  mayStay: () => boolean
  /** Something was taken away, and we don't know yet whether it was this. */
  isLess: () => boolean
  kept: Kept
}

/** When something open is asked for again, and what may stay until then. */
export function createLooking({ ask, wait, isOver, isShown, hide }: LookingNeeds): Looking {
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = 0
  let isOpen = false
  let isAsking = false
  let asksOnceMore = false
  /** Why the old may not stay. `less`: something was taken away. `covered`: nobody could be reached for long. */
  const why = { less: false, covered: false }
  let isRung = false

  async function now(): Promise<void> {
    isOpen = true
    clearTimeout(timer)
    timer = undefined
    const mine = (latest += 1)
    isAsking = true
    asksOnceMore = false
    // What is taken away while it is asked for may still be in the answer.
    const before = { ...why }
    const isAnswered = await ask(() => mine === latest)
    if (mine !== latest) return
    isAsking = false
    const isRungMeanwhile = hasToAskAgain()
    if (isAnswered) {
      if (before.less && !isRungMeanwhile) why.less = false
      if (before.covered) why.covered = false
    }
    if (isRungMeanwhile && !isOver()) void now()
    else later()
  }

  const mayStay = () => !why.less && !why.covered
  const hasToAskAgain = () => asksOnceMore

  function later(): void {
    clearTimeout(timer)
    timer = undefined
    const own = wait() ?? (mayStay() ? undefined : TRY_AGAIN_MS)
    if (!isOpen || isAsking || isOver() || own === undefined) return
    const isNews = own >= NEWS_MS && isShown()
    timer = setTimeout(() => void now(), isRung && isNews ? Math.max(own, RUNG_MS) : own)
  }

  /** One at a time, or a ring now and then would keep a slow phone from ever showing an answer. */
  function again(): void {
    if (isAsking) asksOnceMore = true
    else void now()
  }

  return {
    now,
    stop() {
      isOpen = isAsking = asksOnceMore = false
      latest += 1
      clearTimeout(timer)
      timer = undefined
    },
    mayStay,
    isLess: () => why.less,
    kept: {
      look(less) {
        if (!isOpen || isOver()) return
        why.less ||= less
        again()
      },
      cover() {
        if (!isOpen || isOver() || !isShown()) return
        why.covered = true
        hide()
        again()
      },
      uncover() {
        if (isOpen && !isOver() && !isShown()) again()
      },
      rings(is) {
        if (is === isRung) return
        isRung = is
        if (timer !== undefined) later()
      },
    },
  }
}
