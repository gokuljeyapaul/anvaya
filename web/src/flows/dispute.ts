import type { Check, SafetyThing } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { safetyTroubleWith } from './report'
import type { SafetyTrouble } from './report'

export interface DisputeState {
  doing: 'nothing' | 'working' | 'asked'
  trouble: SafetyTrouble | null
}

export interface DisputeFlow extends Flow<DisputeState> {
  /** Only after their yes to an admin seeing this one thing. Afterwards look at the thing again: it is `disputed`. */
  ask: () => Promise<void>
}

/** Whether to offer it: it is held, and nobody has looked at it twice already. */
export const mayAskSomebody = ({ status, answered }: Pick<Check, 'status' | 'answered'>): boolean =>
  status === 'held' && answered !== 'twice'

/** Asks an admin to look at something of theirs that is held. */
export function createDispute(call: Call, what: SafetyThing): DisputeFlow {
  const state = hold<DisputeState>({ doing: 'nothing', trouble: null })
  return {
    now: state.now,
    watch: state.watch,
    async ask() {
      if (state.now().doing !== 'nothing') return
      state.set({ doing: 'working', trouble: null })
      const asked = await call('dispute', { what, letsAnAdminSeeIt: true })
      state.set(
        asked.ok ? { doing: 'asked', trouble: null } : { doing: 'nothing', trouble: safetyTroubleWith(asked.error) },
      )
    },
  }
}
