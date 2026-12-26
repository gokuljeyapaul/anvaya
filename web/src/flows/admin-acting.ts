import type { AdminCase } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import type { AdminFlow, AdminState, Cases, Closable, One } from './admin-state'
import { troubleOf } from './admin-state'

type Acting = Pick<AdminFlow, 'look' | 'askWhose' | 'decide' | 'shut' | 'openAgain' | 'beginOrder' | 'takeOrder'>

interface ActingNeeds {
  call: Call
  state: { now: () => AdminState; set: (state: AdminState) => void }
  /** Another number once the page was put away. */
  visit: () => number
  /** All that waits, or the door. */
  load: (more?: Partial<Pick<Cases, 'did' | 'trouble'>>) => Promise<void>
  show: (caseId: AdminCase['id'], more?: Partial<Pick<One, 'did' | 'trouble'>>) => Promise<void>
}

/** Which of the two could be closed for this case. Nobody says whose they are. */
export function closableFor({ kind, closures }: Pick<AdminCase, 'kind' | 'closures'>): Closable[] {
  const all: Closable[] = kind === 'person' ? ['account'] : ['account', 'circle']
  return all.filter((of) => !closures.some((one) => one.of === of && one.state === 'for_good'))
}

/** What an admin does about the case that is open, and taking an order. */
export function createActing({ call, state, visit, load, show }: ActingNeeds): Acting {
  /** Null when it was refused, and then the page says why. */
  async function askAbout<T>(ask: (one: One) => Promise<Result<T>>): Promise<T | null> {
    const before = state.now()
    if (before.show !== 'case' || before.isWorking) return null
    const mine = visit()
    state.set({ ...before, isWorking: true, did: null, trouble: null })
    const answer = await ask(before)
    if (mine !== visit()) return null
    if (answer.ok) return answer.data
    if (answer.error === 'look_again') await show(before.one.id, { trouble: 'look_again' })
    // It is gone, or their time is. The list says which.
    else if (answer.error === 'not_found') await load({ trouble: 'look_again' })
    else state.set({ ...before, isWorking: false, did: null, trouble: troubleOf(answer.error) })
    return null
  }

  const changeCase = (more: Partial<Pick<One, 'evidence' | 'whose'>>) => {
    const now = state.now()
    if (now.show === 'case') state.set({ ...now, isWorking: false, ...more })
  }

  /** An account or a circle. The case stays open, because this can be undone there. */
  async function change(ask: (one: AdminCase) => Promise<Result<unknown>>, did: One['did']): Promise<void> {
    const before = state.now()
    if (before.show !== 'case' || before.isWorking) return
    const mine = visit()
    state.set({ ...before, isWorking: true, did: null, trouble: null })
    const done = await ask(before.one)
    if (mine !== visit()) return
    // The case itself may still be there, without anything to close. If it isn't, looking at it leads on.
    if (done.ok) await show(before.one.id, { did })
    else if (done.error === 'not_found') await show(before.one.id, { trouble: 'not_possible' })
    else state.set({ ...before, isWorking: false, did: null, trouble: troubleOf(done.error) })
  }

  return {
    async look(mayShowAChild = false) {
      const evidence = await askAbout(({ one }) =>
        call('lookAtCase', { caseId: one.id, ...(mayShowAChild && { mayShowAChild }) }),
      )
      if (evidence) changeCase({ evidence })
    },
    async askWhose(because) {
      const answer = await askAbout(({ one }) => call('askWhoItIs', { caseId: one.id, because }))
      if (answer) changeCase({ whose: answer.people })
    },
    async decide(decision, reason) {
      const before = state.now()
      if (before.show !== 'case' || (decision === 'open' && before.evidence === null)) return
      const { id: caseId, version } = before.one
      const decided = { caseId, decision, version, ...(reason && { reason }) }
      if (await askAbout(() => call('decideCase', decided))) await load({ did: decision })
    },
    shut: (of, long, reason) =>
      change(
        ({ id: caseId }) => call('shutDown', { caseId, of, for: long, ...(reason && { reason }) }),
        long === 'good' ? 'asked_for_good' : 'shut',
      ),
    openAgain: (of) => change(({ id: caseId }) => call('openAgain', { caseId, of }), 'opened_again'),
    beginOrder() {
      if (state.now().show === 'cases') state.set({ show: 'order', isWorking: false, trouble: null })
    },
    async takeOrder(order) {
      const before = state.now()
      if (before.show !== 'order' || before.isWorking) return
      const mine = visit()
      state.set({ show: 'order', isWorking: true, trouble: null })
      const taken = await call('takeOrder', { order })
      if (mine !== visit()) return
      if (taken.ok) await show(taken.data.id, { did: 'took_order' })
      else if (taken.error === 'not_found') await isStillInside()
      else state.set({ show: 'order', isWorking: false, trouble: troubleOf(taken.error) })
    },
  }

  /** There is no such thing, or their time is over. */
  async function isStillInside(): Promise<void> {
    await load()
    if (state.now().show === 'cases') state.set({ show: 'order', isWorking: false, trouble: 'not_possible' })
  }
}
