import type { Entry, Output, Profile, ThreadId } from '@anvaya/shared'
import type { Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'

/** One card on a timeline. A question with all that belongs to it is one, as `entry.gathering`. */
export interface TimelineItem {
  /** `kind` says what it is. A design shows nothing for a kind it doesn't know. Its `id` is the key: a card moves up. */
  entry: Entry
  /** Something in this gathering hasn't been heard yet. The backend doesn't keep this for a post, letter or memory. */
  isNew: boolean
}

/** Whether there is something older. After `failed`, `more()` tries again. */
export type More = 'none' | 'there' | 'loading' | 'failed'

export interface TimelineShown {
  me: Profile
  timeline: TimelineItem[]
  more: More
}

type Page = Output<'seeTimeline'>
type News = Output<'seeNews'>

export interface Older extends Pick<Flow<unknown>, 'watch'> {
  now: () => Pick<TimelineShown, 'timeline' | 'more'>
  /** Puts a new first page on top of the older ones they have asked for, and forgets what was taken away. */
  begin: (first: Page, news: News) => Promise<void>
  more: () => Promise<void>
  /** For another timeline. What is still on its way is no longer wanted. */
  forget: () => void
}

/** A timeline a page at a time, as far back as somebody has looked. */
export function createOlder(ask: (before: string) => Promise<Result<Page>>): Older {
  let entries: Entry[] = []
  let next: string | null = null
  let news = new Set<ThreadId>()
  let round = 0
  const more = hold<'idle' | 'loading' | 'failed'>('idle')

  function putOnTop(page: Page): void {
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
    const mine = round
    const fresh = [...first.items]
    let before = first.next
    // They may ask for older ones meanwhile, so how far that is can grow.
    while (before !== null && fresh.length < entries.length) {
      const older = await ask(before)
      if (!older.ok || mine !== round) return
      const others = notIn(fresh, older.data.items)
      if (others.length === 0) return
      fresh.push(...others)
      before = older.data.next
    }
    // What they are waiting for has its place after what is there now.
    if (first.next === null || fresh.length === first.items.length || more.now() === 'loading') return
    entries = fresh
    next = before
  }

  return {
    watch: more.watch,
    now() {
      const waiting = more.now()
      const left = next === null ? 'none' : 'there'
      return {
        timeline: entries.map((entry) => ({ entry, isNew: isNew(entry, news) })),
        more: waiting === 'idle' ? left : waiting,
      }
    },
    async begin(first, fresh) {
      // A side is new in the gathering of what it was added to.
      news = new Set(fresh.items.flatMap(({ threadId, sideOf }) => (sideOf ? [threadId, sideOf] : [threadId])))
      putOnTop(first)
      await lookFurtherBack(first)
    },
    async more() {
      const before = next
      if (before === null || more.now() === 'loading') return
      const mine = round
      more.set('loading')
      const older = await ask(before)
      if (mine !== round) return
      // The timeline may have begun again meanwhile, and then this page has no place in it.
      if (older.ok && next === before) {
        entries = [...entries, ...notIn(entries, older.data.items)]
        ;({ next } = older.data)
      }
      more.set(older.ok ? 'idle' : 'failed')
    },
    forget() {
      round += 1
      entries = []
      next = null
      more.set('idle')
    },
  }
}

function notIn(here: Entry[], some: Entry[]): Entry[] {
  const known = new Set(here.map(({ id }) => id))
  return some.filter(({ id }) => !known.has(id))
}

function isNew({ turn, gathering }: Entry, news: Set<ThreadId>): boolean {
  if (!gathering) return false
  const threads = [turn?.threadId, gathering.latest.threadId, ...gathering.waitingFor.map(({ threadId }) => threadId)]
  return threads.some((id) => id !== undefined && news.has(id))
}
