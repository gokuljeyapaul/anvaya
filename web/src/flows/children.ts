import type { AgeBand, Child, ChildId, Circle, CircleId } from '@anvaya/shared'
import { NewName } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { createPage, troubleWith } from './page'
import type { PageFlow, PageState, PageTrouble, Refused } from './page'
import { together } from './together'

/** `guardian`: they haven't said that they are the parent or guardian. `full`: they keep 12 already, so one has to go. */
export type ChildTrouble = 'name' | 'guardian' | 'full' | PageTrouble

/** As it is in the fields. Ask for nothing else about a child. */
export interface AboutChild {
  /** A nickname. */
  name: string
  ageBand: AgeBand
}
export interface NewChild extends AboutChild {
  circleId: CircleId
  isGuardian: boolean
}

export interface ChildrenPage {
  children: Child[]
  /** The circles where they may make a profile. Without any, there is nothing to offer. */
  homes: Pick<Circle, 'id' | 'name'>[]
  doing: 'nothing' | 'working'
  trouble: ChildTrouble | null
}

export interface ChildrenFlow extends PageFlow<ChildrenPage> {
  /** Null when there is no new one, and `trouble` says why. */
  make: (child: NewChild) => Promise<ChildId | null>
}

export interface ChildPage {
  child: Child
  doing: 'nothing' | 'working' | 'saved'
  trouble: ChildTrouble | null
}
/** `removed`, with everything that was kept for the child. */
export type ChildState = PageState<ChildPage> | { show: 'removed'; name: string }

export interface ChildFlow extends Flow<ChildState> {
  open: () => Promise<void>
  close: () => void
  change: (about: AboutChild) => Promise<boolean>
  /** Say before that it takes everything kept for the child, and that posts stay without the nickname. */
  remove: () => Promise<void>
}

const whyNot = (error: Refused): ChildTrouble => (error === 'children_full' ? 'full' : troubleWith(error))

/** Everybody whom they look after. Nobody else ever sees this. */
export function createChildren(call: Call): ChildrenFlow {
  const did = hold<Pick<ChildrenPage, 'doing' | 'trouble'>>({ doing: 'nothing', trouble: null })
  const page = createPage(async () => {
    const all = await together(call('seeProfile', {}), call('seeCircles', {}), call('seeChildren', {}))
    if (!all.ok) return all
    const [me, { items: circles }, { items: children }] = all.data
    const homes = circles.filter(({ members }) => members.some(({ id, role }) => id === me.id && role === 'core'))
    return { ok: true, data: { children, homes } }
  })
  const now = (): PageState<ChildrenPage> => {
    const seen = page.now()
    return seen.show === 'ready' ? { show: 'ready', data: { ...seen.data, ...did.now() } } : seen
  }
  const state = madeOf([page, did], now)

  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    async make({ name: typed, ageBand, circleId, isGuardian }) {
      if (did.now().doing === 'working') return null
      const name = NewName.safeParse(typed)
      if (!name.success || !isGuardian) {
        did.set({ doing: 'nothing', trouble: name.success ? 'guardian' : 'name' })
        return null
      }
      did.set({ doing: 'working', trouble: null })
      const made = await call('createChild', { name: name.data, ageBand, circleId, iAmTheirGuardian: true })
      if (made.ok) await page.open()
      did.set({ doing: 'nothing', trouble: made.ok ? null : whyNot(made.error) })
      return made.ok ? made.data.id : null
    },
  }
}

export function createChild(call: Call, childId: ChildId): ChildFlow {
  const did = hold<Pick<ChildPage, 'doing' | 'trouble'>>({ doing: 'nothing', trouble: null })
  const removed = hold<string | null>(null)
  const page = createPage(() => call('seeChild', { childId }))
  const now = (): ChildState => {
    const name = removed.now()
    if (name !== null) return { show: 'removed', name }
    const seen = page.now()
    return seen.show === 'ready' ? { show: 'ready', data: { child: seen.data, ...did.now() } } : seen
  }
  const state = madeOf([page, did, removed], now)

  return {
    now: state.now,
    watch: state.watch,
    async open() {
      if (removed.now() === null) await page.open()
    },
    close: page.close,
    async change({ name: typed, ageBand }) {
      if (did.now().doing === 'working') return false
      const name = NewName.safeParse(typed)
      if (!name.success) {
        did.set({ doing: 'nothing', trouble: 'name' })
        return false
      }
      did.set({ doing: 'working', trouble: null })
      const changed = await call('updateChild', { childId, name: name.data, ageBand })
      if (changed.ok) await page.open()
      did.set(changed.ok ? { doing: 'saved', trouble: null } : { doing: 'nothing', trouble: whyNot(changed.error) })
      return changed.ok
    },
    async remove() {
      const seen = page.now()
      if (seen.show !== 'ready' || did.now().doing === 'working') return
      did.set({ doing: 'working', trouble: null })
      const done = await call('removeChild', { childId })
      // It may have gone from another phone meanwhile.
      if (done.ok || done.error === 'not_found') {
        page.close()
        removed.set(seen.data.name)
      }
      did.set({ doing: 'nothing', trouble: done.ok ? null : whyNot(done.error) })
    },
  }
}
