import type { ChildId, TimeLimit } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import type { PageTrouble } from './page'

export { TimeLimit } from '@anvaya/shared'

export interface HandOver {
  /** For how long. It begins with what they chose the last time for this child. Null the first time: ask, and choose none for them. */
  chosen: TimeLimit | null
  isBusy: boolean
  /** `way_in_needed`: without a password or a passkey nobody could leave again. Offer to add one, at `useWaysIn`. */
  trouble: 'way_in_needed' | PageTrouble | null
}

export interface HandOverFlow extends Flow<HandOver> {
  open: () => Promise<void>
  choose: (timeLimit: TimeLimit) => void
  /** Without a choice there is no limit, so let them press it only once something is chosen. */
  give: () => Promise<void>
}

/** The parent gives the phone to their child. Say before it that leaving takes their password or passkey. */
export function createHandOver(call: Call, childId: ChildId): HandOverFlow {
  const state = hold<HandOver>({ chosen: null, isBusy: false, trouble: null })
  return {
    now: state.now,
    watch: state.watch,
    async open() {
      const seen = await call('seeChildPhones', { childId })
      // Without an answer they only have to choose anew.
      if (seen.ok && state.now().chosen === null) state.set({ ...state.now(), chosen: seen.data.lastTimeLimit })
    },
    choose(chosen) {
      if (!state.now().isBusy) state.set({ ...state.now(), chosen })
    },
    async give() {
      const { chosen, isBusy } = state.now()
      if (isBusy) return
      state.set({ chosen, isBusy: true, trouble: null })
      const given = await call('openChildView', { childId, ...(chosen && { timeLimit: chosen }) })
      const why = given.ok ? null : given.error
      state.set({ chosen, isBusy: false, trouble: why === null || why === 'way_in_needed' ? why : troubleWith(why) })
    },
  }
}
