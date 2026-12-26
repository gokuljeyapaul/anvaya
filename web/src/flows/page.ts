import type { Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { createLooking } from './looking'
import type { Kept } from './looking'
import type { Player } from './player'

export type Refused = Extract<Result<unknown>, { ok: false }>['error']

/** Why a whole page can't be shown. `not_found` also means "not yours", and one sentence has to do for both. */
export type PageTrouble = 'offline' | 'signed_out' | 'not_found' | 'failed'

const TROUBLE: Partial<Record<Refused, PageTrouble>> = {
  offline: 'offline',
  sign_in_required: 'signed_out',
  not_found: 'not_found',
}
export const troubleWith = (error: Refused): PageTrouble => TROUBLE[error] ?? 'failed'

const TRY_AGAIN_MS = 10_000

/** `gone`: they were looking at it, and it isn't there for them any more. Never say why, or who did it. */
export type PageState<T> = { show: 'loading' } | { show: PageTrouble | 'gone' } | { show: 'ready'; data: T }

export interface PageFlow<T> extends Flow<PageState<T>> {
  /** Also to try again, or to look for something new. */
  open: () => Promise<void>
  close: () => void
}
/** One that shows what others shared, so it hears at once when that changes. */
export interface KeptPage<T> extends PageFlow<T> {
  kept: Kept
}
interface Page<T> extends KeptPage<T> {
  /** Something was taken away, and we couldn't ask yet whether it was this. */
  isLess: () => boolean
}

/**
 * Loads something to show. `mayStay` says whether what was shown may stay without having been asked for. With `everyMs`, it looks again by itself, or as what is shown says: sooner, or not at all.
 */
export function createPage<T>(
  load: (mayStay: () => boolean) => Promise<Result<T>>,
  everyMs?: number | ((data: T) => number | undefined),
): Page<T> {
  const state = hold<PageState<T>>({ show: 'loading' })
  let wasShown = false
  const looking = createLooking({
    async ask(isLatest) {
      const result = await load(() => looking.mayStay() && state.now().show === 'ready')
      if (isLatest()) show(result)
      return result.ok
    },
    wait: () => waitFor(state.now()),
    // Whoever is signed out is typing now, and nothing may take that away.
    isOver: () => ['signed_out', 'not_found', 'gone'].includes(state.now().show),
    isShown: () => state.now().show === 'ready',
    hide() {
      state.set({ show: 'loading' })
    },
  })

  function waitFor(now: PageState<T>): number | undefined {
    if (typeof everyMs !== 'function') return everyMs
    return now.show === 'ready' ? everyMs(now.data) : TRY_AGAIN_MS
  }

  function show(result: Result<T>): void {
    if (result.ok) {
      wasShown = true
      state.set({ show: 'ready', data: result.data })
      return
    }
    const trouble = troubleWith(result.error)
    // What they are looking at is better than nothing, unless it isn't theirs any more.
    const mayStay = (trouble === 'offline' || trouble === 'failed') && looking.mayStay()
    if (state.now().show !== 'ready' || !mayStay)
      state.set({ show: trouble === 'not_found' && wasShown ? 'gone' : trouble })
  }

  return {
    ...{ now: state.now, watch: state.watch, close: looking.stop, kept: looking.kept, isLess: looking.isLess },
    open() {
      if (state.now().show !== 'ready') state.set({ show: 'loading' })
      return looking.now()
    },
  }
}

/** What is gone can't be heard any more, also while it plays. While nobody can be reached, it may come to its end. */
export function quietWithout<T>(
  page: Pick<Page<T>, 'now' | 'watch' | 'isLess'>,
  player: Pick<Player, 'now' | 'forget'>,
  isThere: (data: T, what: string) => boolean,
): void {
  page.watch(() => {
    const [seen, heard] = [page.now(), player.now()]
    if (heard.is === 'quiet' || seen.show === 'loading') return
    const mayEnd = (seen.show === 'offline' || seen.show === 'failed') && !page.isLess()
    if (seen.show === 'ready' ? !isThere(seen.data, heard.what) : !mayEnd) player.forget()
  })
}
