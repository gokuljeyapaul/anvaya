import type { AdminCase, AdminRecord, Output, RequestInput } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import type { Refused } from './page'
import type { Passkeys } from './passkeys'

export type AdminTrouble =
  /** The password or passkey that proves it's them. */
  | 'wrong'
  | 'no_passkey'
  | 'too_many_tries'
  /** Somebody has added something, or it is decided or gone. Nothing was decided. They have to look anew. */
  | 'look_again'
  /** They reported it once, or it was made for a child of theirs. */
  | 'not_yours'
  | 'offline'
  | 'failed'

export type Evidence = Output<'lookAtCase'>
export type Whose = Output<'askWhoItIs'>['people']
export type Because = NonNullable<AdminRecord['because']>

export type AdminState =
  /**
   * For everybody who isn't an admin, signed in or not, and until we know, also when nothing can be reached. Show exactly
   * what an address that isn't there shows.
   */
  | { show: 'nothing_here' }
  /** Only for whoever got to the door before. */
  | { show: 'loading' | 'offline' | 'failed' }
  /** They prove once more who they are. `isOver` when their 15 minutes have ended. */
  | {
      show: 'door'
      provesBy: 'password' | 'passkey'
      isWorking: boolean
      isOver: boolean
      trouble: AdminTrouble | null
    }
  | {
      show: 'cases'
      /** What may be about a child first, then the last one first. */
      cases: AdminCase[]
      hasMore: boolean
      isWorking: boolean
      /** What they decided just now. */
      did: 'open' | 'closed' | null
      trouble: AdminTrouble | null
    }
  | {
      show: 'case'
      one: AdminCase
      /** Null until they tapped to see it. It is only here, and goes with the page. */
      evidence: Evidence | null
      /** Null until they asked, which only a child case or an order allows. */
      whose: Whose | null
      isWorking: boolean
      trouble: AdminTrouble | null
    }
  /** They stopped. Go home. */
  | { show: 'left' }

export interface AdminFlow extends Flow<AdminState> {
  open: () => Promise<void>
  /** Forgets all that was shown. Call it too when the browser puts the page away. */
  close: () => void
  /** With the password while `provesBy` says so. */
  enter: (password?: string) => Promise<void>
  more: () => Promise<void>
  choose: (caseId: AdminCase['id']) => Promise<void>
  /** Back to all that waits. */
  back: () => Promise<void>
  /** Each look is written down. For `why: 'child'`, ask once more before, and say so with `mayShowAChild`. */
  look: (mayShowAChild?: boolean) => Promise<void>
  askWhose: (because: Because) => Promise<void>
  /** Letting it be seen needs a look before. */
  decide: (decision: 'open' | 'closed') => Promise<void>
  leave: () => Promise<void>
}

type Cases = Extract<AdminState, { show: 'cases' }>
type One = Extract<AdminState, { show: 'case' }>
type Door = Extract<AdminState, { show: 'door' }>

const TROUBLE: Partial<Record<Refused, AdminTrouble>> = {
  wrong_credentials: 'wrong',
  too_many_tries: 'too_many_tries',
  look_again: 'look_again',
  not_yours_to_decide: 'not_yours',
  offline: 'offline',
}
const troubleOf = (error: Refused): AdminTrouble => TROUBLE[error] ?? 'failed'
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

  /** Asks something about the one that is open. Null when it was refused, and then the page says why. */
  async function askAbout<T>(ask: (one: One) => Promise<Result<T>>): Promise<T | null> {
    const before = state.now()
    if (before.show !== 'case' || before.isWorking) return null
    const mine = visit
    state.set({ ...before, isWorking: true, trouble: null })
    const answer = await ask(before)
    if (mine !== visit) return null
    if (answer.ok) return answer.data
    if (answer.error === 'look_again') await show(before.one.id, 'look_again')
    // It is gone, or their time is. The list says which.
    else if (answer.error === 'not_found') await load({ trouble: 'look_again' })
    else state.set({ ...before, isWorking: false, trouble: troubleOf(answer.error) })
    return null
  }

  async function show(caseId: AdminCase['id'], trouble: AdminTrouble | null): Promise<void> {
    const mine = visit
    const seen = await call('seeCase', { caseId })
    if (mine !== visit) return
    if (seen.ok) state.set({ show: 'case', one: seen.data, evidence: null, whose: null, isWorking: false, trouble })
    else await load({ trouble: seen.error === 'not_found' ? 'look_again' : troubleOf(seen.error) })
  }

  const changeCase = (more: Partial<Omit<One, 'show'>>) => {
    const now = state.now()
    if (now.show === 'case') state.set({ ...now, isWorking: false, ...more })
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
    async more() {
      const before = state.now()
      if (before.show !== 'cases' || before.isWorking || next === null) return
      const mine = visit
      state.set({ ...before, isWorking: true, trouble: null })
      const older = await call('seeCases', { before: next })
      if (mine !== visit) return
      if (!older.ok) {
        if (older.error === 'not_found') await toTheDoor()
        else state.set({ ...before, isWorking: false, trouble: troubleOf(older.error) })
        return
      }
      ;({ next } = older.data)
      const known = new Set(before.cases.map(({ id }) => id))
      const cases = [...before.cases, ...older.data.items.filter(({ id }) => !known.has(id))]
      state.set({ ...before, cases, hasMore: next !== null, isWorking: false })
    },
    async choose(caseId) {
      const before = state.now()
      if (before.show !== 'cases' || before.isWorking) return
      state.set({ ...before, isWorking: true, trouble: null })
      await show(caseId, null)
    },
    back: () => load(),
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
    async decide(decision) {
      const before = state.now()
      if (before.show !== 'case' || (decision === 'open' && before.evidence === null)) return
      const { id: caseId, version } = before.one
      if (await askAbout(() => call('decideCase', { caseId, decision, version }))) await load({ did: decision })
    },
    async leave() {
      visit += 1
      isInside = false
      forget(unless({ show: 'loading' }))
      const ended = await call('endAdmin', {})
      state.set(ended.ok || ended.error === 'not_found' ? { show: 'left' } : notNow(ended.error))
    },
  }
}
