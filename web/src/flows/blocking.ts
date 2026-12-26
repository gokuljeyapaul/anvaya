import type { Member, Named, PersonId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { createPage } from './page'
import type { PageState } from './page'
import { safetyTroubleWith } from './report'
import type { SafetyTrouble } from './report'
import { together } from './together'

interface Said {
  isWorking: boolean
  /** The last thing that was done, to say so. */
  did: 'blocked' | 'unblocked' | null
  trouble: SafetyTrouble | null
}
export interface BlockingPage extends Said {
  blocked: Named[]
  /** Everybody else in their circles, each once, for whom to choose and for `nameIn`. */
  members: Member[]
}

export interface BlockingFlow extends Flow<PageState<BlockingPage>> {
  open: () => Promise<void>
  close: () => void
  /** Ask before: they won't be told, both stay in the circle, and what they share there isn't seen any more. */
  block: (personId: PersonId) => Promise<void>
  unblock: (personId: PersonId) => Promise<void>
}

/** Whom they blocked. Nobody but them ever sees it. */
export function createBlocking(call: Call): BlockingFlow {
  const said = hold<Said>({ isWorking: false, did: null, trouble: null })
  const page = createPage(async () => {
    const all = await together(call('seeProfile', {}), call('seeCircles', {}), call('seeBlocked', {}))
    if (!all.ok) return all
    const [me, circles, { items: blocked }] = all.data
    const others = circles.items.flatMap(({ members }) => members).filter(({ id }) => id !== me.id)
    return { ok: true, data: { blocked, members: [...new Map(others.map((one) => [one.id, one])).values()] } }
  })
  const state = madeOf([page, said], (): PageState<BlockingPage> => {
    const seen = page.now()
    return seen.show === 'ready' ? { show: 'ready', data: { ...seen.data, ...said.now() } } : seen
  })

  async function does(ask: () => Promise<Result<unknown>>, did: Said['did']): Promise<void> {
    if (said.now().isWorking) return
    said.set({ isWorking: true, did: null, trouble: null })
    const done = await ask()
    if (done.ok) await page.open()
    said.set({ isWorking: false, did: done.ok ? did : null, trouble: done.ok ? null : safetyTroubleWith(done.error) })
  }

  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    block: (personId) => does(() => call('block', { personId }), 'blocked'),
    unblock: (personId) => does(() => call('unblock', { personId }), 'unblocked'),
  }
}
