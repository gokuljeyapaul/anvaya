import type { ChildId, CircleId, ParentRequest } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import { createPage, troubleWith } from './page'
import type { KeptPage, PageState, PageTrouble, Refused } from './page'

/**
 * `guardian`: they haven't said that they are the parent or guardian. `full`: they look after 12 already. `look_again`: it
 * was taken back, or the circles have changed. What is shown now is how it is.
 */
export type RequestTrouble = 'guardian' | 'full' | 'look_again' | PageTrouble

interface Did {
  isWorking: boolean
  trouble: RequestTrouble | null
  /** What they said last, to say so. The request itself is gone from the list. */
  did: { is: 'agreed' | 'refused'; childId: ChildId; name: string } | null
}
export interface ParentRequestsPage extends Did {
  requests: ParentRequest[]
}

export interface ParentRequestsFlow extends KeptPage<ParentRequestsPage> {
  /** `circleIds`: those that they switched on. The child goes from every other, so begin with all of them off, and say so. */
  agree: (childId: ChildId, yes: { isGuardian: boolean; circleIds: CircleId[] }) => Promise<boolean>
  refuse: (childId: ChildId) => Promise<boolean>
}

const TROUBLE: Partial<Record<Refused, RequestTrouble>> = { children_full: 'full', not_found: 'look_again' }

/** Who asks them to look after a child together. */
export function createParentRequests(call: Call): ParentRequestsFlow {
  const said = hold<Did>({ isWorking: false, trouble: null, did: null })
  const page = createPage(() => call('seeParentRequests', {}))
  const state = madeOf([page, said], (): PageState<ParentRequestsPage> => {
    const seen = page.now()
    return seen.show === 'ready' ? { show: 'ready', data: { requests: seen.data.items, ...said.now() } } : seen
  })

  async function answer(childId: ChildId, is: 'agreed' | 'refused', ask: () => Promise<Result<unknown>>) {
    const seen = page.now()
    const request = seen.show === 'ready' ? seen.data.items.find((one) => one.childId === childId) : undefined
    if (!request || said.now().isWorking) return false
    said.set({ isWorking: true, trouble: null, did: null })
    const done = await ask()
    if (done.ok || done.error === 'not_found') await page.open()
    said.set({
      isWorking: false,
      trouble: done.ok ? null : (TROUBLE[done.error] ?? troubleWith(done.error)),
      did: done.ok ? { is, childId, name: request.name } : null,
    })
    return done.ok
  }

  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    kept: page.kept,
    async agree(childId, { isGuardian, circleIds }) {
      if (!isGuardian) {
        said.set({ isWorking: false, trouble: 'guardian', did: null })
        return false
      }
      return answer(childId, 'agreed', () => call('becomeParent', { childId, iAmTheirGuardian: true, circleIds }))
    },
    refuse: (childId) => answer(childId, 'refused', () => call('stepBack', { childId })),
  }
}
