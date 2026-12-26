import type { CircleId } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'

export type SuggestedInState =
  | { show: 'loading' }
  /** A circle where whoever invited them suggested who they are, for `useMyTag`. Null when there is none. */
  | { show: 'known'; circleId: CircleId | null }

export interface SuggestedInFlow extends Flow<SuggestedInState> {
  open: () => Promise<void>
}

/** For right after joining, because an invitation doesn't say which circle it was for. It never holds anybody up. */
export function createSuggestedIn(call: Call): SuggestedInFlow {
  const state = hold<SuggestedInState>({ show: 'loading' })
  return {
    now: state.now,
    watch: state.watch,
    async open() {
      const circles = await call('seeCircles', {})
      const ids = circles.ok ? circles.data.items.map(({ id }) => id) : []
      const tags = await Promise.all(ids.map((circleId) => call('seeMyTag', { circleId })))
      const n = tags.findIndex((one) => one.ok && one.data.suggested !== null)
      state.set({ show: 'known', circleId: ids[n] ?? null })
    },
  }
}
