import type { Circle, CircleId, Entry, Output, Profile, ThreadId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import type { Flow } from './held'
import { createPage } from './page'
import type { PageState } from './page'
import { together } from './together'

/** One card on a timeline. A question with all that belongs to it is one, as `entry.gathering`. */
export interface TimelineItem {
  /** `kind` says what it is. A design shows nothing for a kind it doesn't know. Its `id` is the key: a card moves up. */
  entry: Entry
  /** Something in this gathering hasn't been heard yet. The backend doesn't keep this for a post, letter or memory. */
  isNew: boolean
}

export interface CirclePage {
  me: Profile
  circle: Circle
  /** The last to arrive comes first. */
  timeline: TimelineItem[]
  /** Whether there is something older. After `failed`, `more()` tries again. */
  more: 'none' | 'there' | 'loading' | 'failed'
}

export interface CircleFlow extends Flow<PageState<CirclePage>> {
  open: () => Promise<void>
  close: () => void
  more: () => Promise<void>
}

interface CircleNeeds {
  call: Call
  circleId: CircleId
  everyMs: number
}

type Page = Output<'seeCircleTimeline'>

export function createCircle({ call, circleId, everyMs }: CircleNeeds): CircleFlow {
  let entries: Entry[] = []
  let next: string | null = null
  let news = new Set<ThreadId>()
  const more = hold<'idle' | 'loading' | 'failed'>('idle')

  async function load(): Promise<Result<Omit<CirclePage, 'more' | 'timeline'>>> {
    const all = await together(
      ...[call('seeProfile', {}), call('seeCircle', { circleId }), call('seeCircleTimeline', { circleId })],
      call('seeNews', { limit: 50 }),
    )
    if (!all.ok) return all
    const [me, circle, page, fresh] = all.data
    // A side is new in the gathering of what it was added to.
    news = new Set(fresh.items.flatMap(({ threadId, sideOf }) => (sideOf ? [threadId, sideOf] : [threadId])))
    begin(page)
    await lookFurtherBack(page)
    return { ok: true, data: { me, circle } }
  }

  /** Puts the first page on top of the older ones they have asked for. */
  function begin(page: Page): void {
    // What came up meanwhile says nothing about what is between.
    const known = new Map(entries.map(({ id, arrivedAt }) => [id, arrivedAt]))
    const stays = ({ id, arrivedAt }: Entry) => known.has(id) && known.get(id) === arrivedAt
    const last = page.next === null ? undefined : page.items.findLast(stays)
    if (!last) {
      // There is nothing older, or so much is new that something in between may be missing.
      entries = page.items
      ;({ next } = page)
      return
    }
    const here = new Set(page.items.map(({ id }) => id))
    const older = entries.slice(entries.findIndex(({ id }) => id === last.id) + 1)
    entries = [...page.items, ...older.filter(({ id }) => !here.has(id))]
  }

  /** What was taken away goes from the older ones too. As far back as they have looked, and no further. */
  async function lookFurtherBack(first: Page): Promise<void> {
    const fresh = [...first.items]
    let before = first.next
    // They may ask for older ones meanwhile, so how far that is can grow.
    while (before !== null && fresh.length < entries.length) {
      const older = await call('seeCircleTimeline', { circleId, before })
      if (!older.ok) return
      const known = new Set(fresh.map(({ id }) => id))
      const others = older.data.items.filter(({ id }) => !known.has(id))
      if (others.length === 0) return
      fresh.push(...others)
      before = older.data.next
    }
    // What they are waiting for has its place after what is there now.
    if (first.next === null || fresh.length === first.items.length || more.now() === 'loading') return
    entries = fresh
    next = before
  }

  const page = createPage(load, everyMs)

  function now(): PageState<CirclePage> {
    const state = page.now()
    if (state.show !== 'ready') return state
    const waiting = more.now()
    const left = next === null ? 'none' : 'there'
    const data: CirclePage = {
      ...state.data,
      timeline: entries.map((entry) => ({ entry, isNew: isNew(entry, news) })),
      more: waiting === 'idle' ? left : waiting,
    }
    return { show: 'ready', data }
  }
  const state = madeOf([page, more], now)

  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    async more() {
      const before = next
      if (before === null || more.now() === 'loading') return
      more.set('loading')
      const older = await call('seeCircleTimeline', { circleId, before })
      // The timeline may have begun again meanwhile, and then this page has no place in it.
      if (older.ok && next === before) {
        const known = new Set(entries.map(({ id }) => id))
        entries = [...entries, ...older.data.items.filter(({ id }) => !known.has(id))]
        ;({ next } = older.data)
      }
      more.set(older.ok ? 'idle' : 'failed')
    },
  }
}

function isNew({ turn, gathering }: Entry, news: Set<ThreadId>): boolean {
  if (!gathering) return false
  const threads = [turn?.threadId, gathering.latest.threadId, ...gathering.waitingFor.map(({ threadId }) => threadId)]
  return threads.some((id) => id !== undefined && news.has(id))
}
