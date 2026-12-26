import type { AgeBand, Child, ChildId, Circle, CircleId } from '@anvaya/shared'
import { NewName } from '@anvaya/shared'
import type { Call } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { createPage, troubleWith } from './page'
import type { PageFlow, PageState, PageTrouble, Refused } from './page'
import { together } from './together'

/**
 * `guardian`: they haven't said that they are the parent or guardian. `full`: they keep 12 already, so one has to go.
 * `not_allowed_yet`: the profile is there, but the yes to a circle didn't arrive. The child's page can say it again.
 * `not_only_parent`: there is another parent, so it isn't theirs alone to remove. Offer `stepBack` of `useChildCircles`.
 */
export type ChildTrouble = 'name' | 'guardian' | 'full' | 'not_allowed_yet' | 'not_only_parent' | PageTrouble

/** As it is in the fields. Ask for nothing else about a child. */
export interface AboutChild {
  /** A nickname. */
  name: string
  ageBand: AgeBand
}
export interface NewChild extends AboutChild {
  /** One of `homes`, where the profile is made. That alone allows the child nowhere. */
  circleId: CircleId
  /**
   * Some of `circles`, where they say yes to the child right away. Say beside it that everybody there will see the
   * nickname. `newChildFrom` has what to begin with.
   */
  allowedIn: readonly CircleId[]
  isGuardian: boolean
}

export interface ChildrenPage {
  children: Child[]
  /** The circles where they may make a profile. Without any, there is nothing to offer. */
  homes: Pick<Circle, 'id' | 'name'>[]
  /** All their circles where children can be. */
  circles: Pick<Circle, 'id' | 'name'>[]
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

const TROUBLE: Partial<Record<Refused, ChildTrouble>> = { children_full: 'full', not_only_parent: 'not_only_parent' }
const whyNot = (error: Refused): ChildTrouble => TROUBLE[error] ?? troubleWith(error)

/**
 * What a new profile begins with. The circle they come from is chosen, or their only one. Otherwise none is, because we
 * don't know which one they mean. Null when they can't make a profile.
 */
export function newChildFrom(
  { homes, circles }: Pick<ChildrenPage, 'homes' | 'circles'>,
  from?: string,
): Pick<NewChild, 'circleId' | 'allowedIn'> | null {
  const home = homes.find(({ id }) => id === from) ?? homes[0]
  const meant = circles.length === 1 ? circles : circles.filter(({ id }) => id === from)
  return home ? { circleId: home.id, allowedIn: meant.map(({ id }) => id) } : null
}

/** Everybody whom they look after. Nobody else ever sees this. */
export function createChildren(call: Call): ChildrenFlow {
  const did = hold<Pick<ChildrenPage, 'doing' | 'trouble'>>({ doing: 'nothing', trouble: null })
  const page = createPage(async () => {
    const all = await together(call('seeProfile', {}), call('seeCircles', {}), call('seeChildren', {}))
    if (!all.ok) return all
    const [me, { items: circles }, { items: children }] = all.data
    const homes = circles.filter(({ members }) => members.some(({ id, role }) => id === me.id && role === 'core'))
    const open = circles.filter(({ withoutChildren }) => !withoutChildren).map(({ id, name }) => ({ id, name }))
    return { ok: true, data: { children, homes, circles: open } }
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
    async make({ name: typed, ageBand, circleId, allowedIn, isGuardian }) {
      if (did.now().doing === 'working') return null
      const name = NewName.safeParse(typed)
      if (!name.success || !isGuardian) {
        did.set({ doing: 'nothing', trouble: name.success ? 'guardian' : 'name' })
        return null
      }
      did.set({ doing: 'working', trouble: null })
      const made = await call('createChild', { name: name.data, ageBand, circleId, iAmTheirGuardian: true })
      if (!made.ok) {
        did.set({ doing: 'nothing', trouble: whyNot(made.error) })
        return null
      }
      const { id: childId } = made.data
      const said = await Promise.all(allowedIn.map((one) => call('allowChild', { childId, circleId: one })))
      await page.open()
      did.set({ doing: 'nothing', trouble: said.every(({ ok }) => ok) ? null : 'not_allowed_yet' })
      return childId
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
