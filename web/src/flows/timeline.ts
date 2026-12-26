import type { Check, Entry, Happened, Member, MemoryCard, Post, Profile, RequestInput } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { asList } from './looking'
import type { KeptList } from './looking'
import { arrivedAt, createOlder, timelineOf } from './older'
import type { TimelineShown } from './older'
import { createPage } from './page'
import type { PageState } from './page'
import { together } from './together'

export interface Search {
  /** By when things reached them, or by when they happened. The second has only what somebody has dated. */
  by: 'arrived' | 'happened'
  /** As exactly as they know it: a year, a month or a day. Null for all of it. */
  on: Happened | null
}

export interface TimelinePage extends TimelineShown {
  /** Of all their circles, for `nameIn`. */
  members: Member[]
  search: Search
  /** After `failed`, `open()` tries again. Until it is `nothing`, never say that there is nothing on that day. */
  looking: 'nothing' | 'looking' | 'failed'
}

export interface TimelineFlow extends Flow<PageState<TimelinePage>> {
  open: () => Promise<void>
  close: () => void
  more: () => Promise<void>
  /** Shows only those days, or everything in another order. */
  find: (search: Search) => Promise<void>
  kept: KeptList
}

const two = (n: number) => String(n).padStart(2, '0')

/** The first and the last day that "1974", "June 1974" or "2 June 1974" may mean. */
export function daysOf({ year, month, day }: Happened): { from: string; to: string } {
  const on = (m: number, d: number) => `${String(year).padStart(4, '0')}-${two(m)}-${two(d)}`
  if (month === undefined) return { from: on(1, 1), to: on(12, 31) }
  if (day !== undefined) return { from: on(month, day), to: on(month, day) }
  // The calendar repeats every 400 years, and JavaScript misreads the years before 100.
  const last = new Date(Date.UTC(2000 + (year % 400), month, 0)).getUTCDate()
  return { from: on(month, 1), to: on(month, last) }
}

/** Somebody's own timeline, across all their circles, with what they keep for themselves. */
export function createTimeline({ call, everyMs }: { call: Call; everyMs: number }): TimelineFlow {
  let search: Search = { by: 'arrived', on: null }
  const asked = (): RequestInput<'seeTimeline'> => ({ order: search.by, ...(search.on && daysOf(search.on)) })
  const older = createOlder((before) => call('seeTimeline', { ...asked(), before }), arrivedAt)
  const looking = hold<TimelinePage['looking']>('nothing')

  async function load(mayStay: () => boolean): Promise<Result<{ me: Profile; members: Member[] }>> {
    const begin = older.begin()
    const mine = search
    const all = await together(...[call('seeProfile', {}), call('seeCircles', {}), call('seeTimeline', asked())])
    // They are looking for something else by now, and that answer comes by itself.
    if (mine !== search) return all.ok ? { ok: false, error: 'offline' } : all
    if (!all.ok) {
      if (looking.now() === 'looking') looking.set('failed')
      return all
    }
    const [me, circles, first] = all.data
    await begin(first, mayStay)
    if (mine === search) looking.set('nothing')
    return { ok: true, data: { me, members: circles.items.flatMap(({ members }) => members) } }
  }

  const page = createPage(load, everyMs)
  const state = madeOf([page, older, looking], (): PageState<TimelinePage> => {
    const now = page.now()
    if (now.show !== 'ready') return now
    return { show: 'ready', data: { ...now.data, ...timelineOf(older), search, looking: looking.now() } }
  })

  async function open(): Promise<void> {
    if (looking.now() === 'failed') looking.set('looking')
    await page.open()
  }

  return {
    ...{ now: state.now, watch: state.watch, open, close: page.close, kept: asList(page.kept), more: older.more },
    async find(wanted) {
      search = wanted
      older.forget()
      looking.set('looking')
      await page.open()
    },
  }
}

/**
 * Who has it. `only_me`: they never shared it. `not_yet`: they did, and nobody else sees it so far, because it is being
 * checked or waits before it opens.
 */
export function whoHas({ private: isPrivate, post, letter, memory }: Entry): 'only_me' | 'not_yet' | 'shared' {
  if (isPrivate) return 'only_me'
  const isClosed = letter ? letter.opensAt !== undefined : isClosedEverywhere(post ?? memory)
  return isClosed || isUnchecked(post ?? letter ?? memory) ? 'not_yet' : 'shared'
}

const isUnchecked = (one: { check?: Check | undefined } | null) =>
  one?.check !== undefined && one.check.status !== 'fine'

/** Only its author is told where it is shared. */
function isClosedEverywhere(mine: Post | MemoryCard | null): boolean {
  const { circles, waits = [] } = mine ?? {}
  return waits.length > 0 && waits.length === circles?.length
}
