import type { AdminCase, RequestInput } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { createActing } from './admin-acting'
import { troubleOf } from './admin-state'
import type { AdminFlow, AdminState, AdminTrouble, Cases, Door, One, Records } from './admin-state'
import { hold } from './held'
import type { Refused } from './page'
import type { Passkeys } from './passkeys'
import { together } from './together'

/** As long as the backend knows them as an admin. */
const LASTS_MS = 15 * 60_000
/** Proves nothing, and isn't counted as a try. Only an admin hears that something is wrong with it. */
const NO_PROOF = { password: '' }

/** The pages of the two admins, at `/admin`. Nothing of it is kept on the phone. */
export function createAdmin(call: Call, passkeys: Passkeys): AdminFlow {
  const state = hold<AdminState>({ show: 'nothing_here' })
  let isKnown = false
  let next: string | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let isInside = false
  /** Grows when the page is put away, so that no answer comes after that. */
  let visit = 0

  /** A stranger without a connection would else see that there is something to load. */
  const unless = (one: AdminState): AdminState => (isKnown ? one : { show: 'nothing_here' })
  const notNow = (error: Refused) => unless({ show: error === 'offline' ? 'offline' : 'failed' })

  const forget = (then: AdminState) => {
    clearTimeout(timer)
    timer = undefined
    next = null
    state.set(then)
  }

  /** Only an admin gets to the door. For everybody else nothing is there. */
  async function whatIsThere(isOver: boolean): Promise<AdminState> {
    const asked = await call('startAdmin', { proof: NO_PROOF })
    if (asked.ok) return unless({ show: 'failed' })
    if (asked.error === 'not_found') return { show: 'nothing_here' }
    if (asked.error !== 'invalid_request') return notNow(asked.error)
    const ways = await call('seeWaysIn', {})
    if (!ways.ok) return notNow(ways.error)
    const provesBy = ways.data.hasPassword ? 'password' : 'passkey'
    isKnown = true
    return { show: 'door', provesBy, isWorking: false, isOver, trouble: null }
  }

  /** The session has ended, or it never began. */
  async function toTheDoor(): Promise<void> {
    const mine = visit
    const wasInside = isInside
    isInside = false
    // Nothing stays on the screen while we ask.
    forget(unless({ show: 'loading' }))
    const there = await whatIsThere(wasInside)
    if (mine === visit) state.set(there)
  }

  /** Nothing stays on the screen of a phone that was put down. */
  function begin(): void {
    isInside = true
    isKnown = true
    timer ??= setTimeout(() => {
      visit += 1
      void toTheDoor()
    }, LASTS_MS)
  }

  async function load(more: Partial<Pick<Cases, 'did' | 'trouble'>> = {}): Promise<void> {
    const mine = visit
    const seen = await call('seeCases', {})
    if (mine !== visit) return
    if (!seen.ok) {
      if (seen.error === 'not_found') await toTheDoor()
      else forget(notNow(seen.error))
      return
    }
    begin()
    ;({ next } = seen.data)
    const cases = { cases: seen.data.items, hasMore: next !== null }
    state.set({ show: 'cases', ...cases, isWorking: false, did: null, trouble: null, ...more })
  }

  async function prove(password: string): Promise<RequestInput<'startAdmin'>['proof'] | AdminTrouble> {
    const now = state.now()
    if (now.show === 'door' && now.provesBy === 'password') return { password }
    const started = await call('startProof', { for: 'be_admin' })
    if (!started.ok) return troubleOf(started.error)
    const passkey = await passkeys.use(started.data.options).catch(() => null)
    return passkey ? { passkey } : 'no_passkey'
  }

  /** One case, without anything of what was shared. */
  async function show(caseId: AdminCase['id'], more: Partial<Pick<One, 'did' | 'trouble'>> = {}): Promise<void> {
    const mine = visit
    const seen = await call('seeCase', { caseId })
    if (mine !== visit) return
    if (seen.ok) {
      const fresh = { evidence: null, whose: null, isWorking: false, did: null, trouble: null }
      state.set({ show: 'case', one: seen.data, ...fresh, ...more })
    } else await load({ trouble: seen.error === 'not_found' ? 'look_again' : troubleOf(seen.error) })
  }

  async function enter(password = ''): Promise<void> {
    const door = state.now()
    if (door.show !== 'door' || door.isWorking) return
    const mine = visit
    const stay = (trouble: AdminTrouble): Door => ({ ...door, isWorking: false, isOver: false, trouble })
    state.set({ ...door, isWorking: true, trouble: null })
    const proof = await prove(password)
    if (mine !== visit) return
    if (typeof proof === 'string') {
      state.set(stay(proof))
      return
    }
    const entered = await call('startAdmin', { proof })
    if (mine !== visit) return
    if (!entered.ok) {
      state.set(stay(entered.error === 'invalid_request' ? 'wrong' : troubleOf(entered.error)))
      return
    }
    await load()
  }

  async function seeRecords(): Promise<void> {
    const mine = visit
    state.set({ show: 'loading' })
    const all = await together(call('seeRecords', {}), call('seeProfile', {}))
    if (mine !== visit) return
    if (!all.ok) {
      await load({ trouble: all.error === 'not_found' ? 'look_again' : troubleOf(all.error) })
      return
    }
    const [page, me] = all.data
    ;({ next } = page)
    const records = { records: page.items, me: me.id, hasMore: next !== null }
    state.set({ show: 'records', ...records, isWorking: false, trouble: null })
  }

  async function more(): Promise<void> {
    const before = state.now()
    if ((before.show !== 'cases' && before.show !== 'records') || before.isWorking || next === null) return
    const mine = visit
    state.set({ ...before, isWorking: true, trouble: null })
    const older = await olderThan(call, before, next)
    if (mine !== visit) return
    if (older.ok) {
      ;({ next } = older.data)
      state.set({ ...older.data.all, hasMore: next !== null })
    } else if (older.error === 'not_found') await toTheDoor()
    else state.set({ ...before, isWorking: false, trouble: troubleOf(older.error) })
  }

  return {
    now: state.now,
    watch: state.watch,
    open: () => load(),
    close() {
      visit += 1
      isKnown = false
      forget({ show: 'nothing_here' })
    },
    enter,
    more,
    async choose(caseId) {
      const before = state.now()
      if ((before.show !== 'cases' && before.show !== 'records') || before.isWorking) return
      state.set({ ...before, isWorking: true, trouble: null })
      await show(caseId)
    },
    back: () => load(),
    seeRecords,
    ...createActing({ call, state, visit: () => visit, load, show }),
    async leave() {
      visit += 1
      isInside = false
      forget(unless({ show: 'loading' }))
      const ended = await call('endAdmin', {})
      state.set(ended.ok || ended.error === 'not_found' ? { show: 'left' } : notNow(ended.error))
    },
  }
}

/** What is there already, with what comes before it. */
async function olderThan(
  call: Call,
  shown: Cases | Records,
  before: string,
): Promise<Result<{ all: Cases | Records; next: string | null }>> {
  if (shown.show === 'cases') {
    const page = await call('seeCases', { before })
    return page.ok ? { ok: true, data: { all: { ...shown, cases: both(shown.cases, page.data) }, ...page.data } } : page
  }
  const page = await call('seeRecords', { before })
  return page.ok
    ? { ok: true, data: { all: { ...shown, records: both(shown.records, page.data) }, ...page.data } }
    : page
}

function both<T extends { id: string }>(here: T[], { items }: { items: T[] }): T[] {
  const known = new Set(here.map(({ id }) => id))
  return [...here, ...items.filter(({ id }) => !known.has(id))]
}
