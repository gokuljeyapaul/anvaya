import type { ChildId, ChildPhones } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold, madeOf } from './held'
import { createPage, troubleWith } from './page'
import type { KeptPage, PageState, PageTrouble } from './page'

export interface ChildPhonesPage {
  /** One's own phones that are in this child's view now. `until` is when it ends by itself, or null. */
  openOn: ChildPhones['openOn']
  isBusy: boolean
  /** They have just ended it here, and it wasn't handed over again since. Say that the phone is still locked. */
  isEnded: boolean
  trouble: PageTrouble | null
}
export interface ChildPhonesFlow extends KeptPage<ChildPhonesPage> {
  /** On all of them. */
  end: () => Promise<void>
}

/** For a parent, on another phone than the one in the child's hand. */
export function createChildPhones(call: Call, childId: ChildId, everyMs: number): ChildPhonesFlow {
  const did = hold<Omit<ChildPhonesPage, 'openOn'>>({ isBusy: false, isEnded: false, trouble: null })
  const page = createPage(() => call('seeChildPhones', { childId }), everyMs)
  const state = madeOf([page, did], (): PageState<ChildPhonesPage> => {
    const seen = page.now()
    if (seen.show !== 'ready') return seen
    const { openOn } = seen.data
    const isEnded = did.now().isEnded && openOn.length === 0
    return { show: 'ready', data: { openOn, ...did.now(), isEnded } }
  })
  return {
    ...{ now: state.now, watch: state.watch, open: page.open, close: page.close, kept: page.kept },
    async end() {
      if (did.now().isBusy) return
      did.set({ isBusy: true, isEnded: false, trouble: null })
      const done = await call('endChildViews', { childId })
      if (done.ok) await page.open()
      did.set({ isBusy: false, isEnded: done.ok, trouble: done.ok ? null : troubleWith(done.error) })
    },
  }
}
