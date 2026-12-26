import type { Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'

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

/** Loads something to show. With `everyMs`, it looks again by itself, or as what is shown says: sooner, or not at all. */
export function createPage<T>(
  load: () => Promise<Result<T>>,
  everyMs?: number | ((data: T) => number | undefined),
): PageFlow<T> {
  const state = hold<PageState<T>>({ show: 'loading' })
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = 0
  let wasShown = false

  function open(): Promise<void> {
    if (state.now().show !== 'ready') state.set({ show: 'loading' })
    return look()
  }

  async function look(): Promise<void> {
    clearTimeout(timer)
    const mine = (latest += 1)
    const result = await load()
    if (mine !== latest) return
    show(result)
    // Whoever is signed out is typing now, and nothing may take that away.
    const { show: shown } = state.now()
    const mayChange = shown !== 'signed_out' && shown !== 'not_found' && shown !== 'gone'
    const wait = waitFor(state.now())
    if (wait !== undefined && mayChange) timer = setTimeout(() => void look(), wait)
  }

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
    const mayStay = trouble === 'offline' || trouble === 'failed'
    if (state.now().show !== 'ready' || !mayStay)
      state.set({ show: trouble === 'not_found' && wasShown ? 'gone' : trouble })
  }

  return {
    now: state.now,
    watch: state.watch,
    open,
    close() {
      latest += 1
      clearTimeout(timer)
    },
  }
}
