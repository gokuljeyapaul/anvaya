import type { Entry, Profile } from '@anvaya/shared'
import type { Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'

/** One card on a timeline. A question with all that belongs to it is one, as `entry.gathering`. */
export interface TimelineItem {
  /** `kind` says what it is. A design shows nothing for a kind it doesn't know. Its `id` is the key: a card moves up. */
  entry: Entry
  /** They haven't opened it yet, or something in this gathering hasn't been heard yet. */
  isNew: boolean
}

/** Whether there is something older. After `failed`, `more()` tries again. */
export type More = 'none' | 'there' | 'loading' | 'failed'

export interface TimelineShown {
  me: Profile
  timeline: TimelineItem[]
  more: More
}

interface Some<T> {
  items: T[]
  next: string | null
}

export interface Older<T> extends Pick<Flow<unknown>, 'watch'> {
  now: () => { items: T[]; more: More }
  /**
   * Say it before asking for a new first page, and give it that. It goes on top of the older ones they have asked for,
   * and what was taken away goes. Unless the old `mayStay`, only what was asked for anew is left.
   */
  begin: () => (first: Some<T>, mayStay: () => boolean) => Promise<void>
  more: () => Promise<void>
  /** For another timeline. What is still on its way is no longer wanted. */
  forget: () => void
}

/** A list a page at a time, as far back as somebody has looked. `placeOf` is another one for a card that moved up. */
export function createOlder<T extends { id: string }>(
  ask: (before: string) => Promise<Result<Some<T>>>,
  placeOf: (one: T) => string,
): Older<T> {
  let items: T[] = []
  let next: string | null = null
  let round = 0
  let begun = 0
  /** What was asked for before this may have what was taken away since. */
  let sure = 0
  const more = hold<'idle' | 'loading' | 'failed'>('idle')

  function putOnTop(page: Some<T>): void {
    // What came up meanwhile says nothing about what is between.
    const known = new Map(items.map((one) => [one.id, placeOf(one)]))
    const stays = (one: T) => known.has(one.id) && known.get(one.id) === placeOf(one)
    const last = page.next === null ? undefined : page.items.findLast(stays)
    if (!last) {
      // There is nothing older, or so much is new that something in between may be missing.
      ;({ items, next } = page)
      return
    }
    const older = items.slice(items.findIndex(({ id }) => id === last.id) + 1)
    items = [...page.items, ...notIn(page.items, older)]
  }

  /** As far back as they have looked, and no further. Gives back whether all of it was asked for. */
  async function lookFurtherBack(first: Some<T>, isWanted: () => boolean): Promise<Some<T> & { isAll: boolean }> {
    const fresh = [...first.items]
    let before = first.next
    // They may ask for older ones meanwhile, so how far that is can grow.
    while (before !== null && fresh.length < items.length) {
      const older = await ask(before)
      if (!older.ok || !isWanted()) return { items: fresh, next: before, isAll: false }
      const others = notIn(fresh, older.data.items)
      if (others.length === 0) return { items: fresh, next: before, isAll: false }
      fresh.push(...others)
      before = older.data.next
    }
    return { items: fresh, next: before, isAll: true }
  }

  function begin() {
    const mine = (begun += 1)
    const isWanted = () => mine === begun
    return async (first: Some<T>, mayStay: () => boolean) => {
      // One that began later knows better, also when this one is answered last.
      if (!isWanted()) return
      putOnTop(first)
      const { isAll, ...fresh } = await lookFurtherBack(first, isWanted)
      if (!isWanted()) return
      if (!mayStay()) {
        sure += 1
        ;({ items, next } = fresh)
        // What they are waiting for has its place after what is there now.
      } else if (isAll && more.now() !== 'loading') ({ items, next } = fresh)
    }
  }

  async function askForMore(): Promise<void> {
    const before = next
    if (before === null) {
      more.set('idle')
      return
    }
    const [mine, asOf] = [round, sure]
    const older = await ask(before)
    if (mine !== round) return
    if (asOf !== sure) {
      await askForMore()
      return
    }
    // The list may have begun again meanwhile, and then this page has no place in it.
    if (older.ok && next === before) {
      items = [...items, ...notIn(items, older.data.items)]
      ;({ next } = older.data)
    }
    more.set(older.ok ? 'idle' : 'failed')
  }

  return {
    ...{ watch: more.watch, begin },
    now() {
      const waiting = more.now()
      const left = next === null ? 'none' : 'there'
      return { items, more: waiting === 'idle' ? left : waiting }
    },
    async more() {
      if (next === null || more.now() === 'loading') return
      more.set('loading')
      await askForMore()
    },
    forget() {
      round += 1
      begun += 1
      items = []
      next = null
      more.set('idle')
    },
  }
}

function notIn<T extends { id: string }>(here: T[], some: T[]): T[] {
  const known = new Set(here.map(({ id }) => id))
  return some.filter(({ id }) => !known.has(id))
}

/** When it arrived, since a card moves up when something new belongs to it. */
export const arrivedAt = (entry: Entry): string => entry.arrivedAt

export function timelineOf(older: Older<Entry>): Pick<TimelineShown, 'timeline' | 'more'> {
  const { items, more } = older.now()
  return { timeline: items.map((entry) => ({ entry, isNew: entry.isNew })), more }
}
