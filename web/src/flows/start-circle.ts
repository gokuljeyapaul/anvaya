import type { Circle } from '@anvaya/shared'
import { NewName } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { troubleWith } from './page'
import type { PageTrouble, Refused } from './page'

/** `too_many_circles`: they are in as many as one person can be. Leaving one makes room. */
export type StartCircleTrouble = 'name' | 'too_many_circles' | PageTrouble

export type StartCircleState =
  { show: 'form'; sending: boolean; trouble: StartCircleTrouble | null } | { show: 'started'; circle: Circle }

export interface StartCircleFlow extends Flow<StartCircleState> {
  /** Whoever starts it runs it, and can invite. */
  start: (name: string) => Promise<void>
}

export function createStartCircle(call: Call): StartCircleFlow {
  const state = hold<StartCircleState>({ show: 'form', sending: false, trouble: null })
  return {
    now: state.now,
    watch: state.watch,
    async start(typed) {
      const before = state.now()
      if (before.show === 'started' || before.sending) return
      const name = NewName.safeParse(typed)
      state.set({ show: 'form', sending: name.success, trouble: name.success ? null : 'name' })
      if (!name.success) return
      const started = await call('startCircle', { name: name.data })
      state.set(
        started.ok
          ? { show: 'started', circle: started.data }
          : { show: 'form', sending: false, trouble: whyNot(started.error) },
      )
    },
  }
}

const whyNot = (error: Refused): StartCircleTrouble =>
  error === 'too_many_circles' ? 'too_many_circles' : troubleWith(error)
