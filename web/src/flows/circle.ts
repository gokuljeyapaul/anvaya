import type { Circle, CircleId, Entry, Output, Profile, Thread, ThreadCard, ThreadId } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold } from './held'
import type { Flow } from './held'
import { createPage } from './page'
import type { PageState } from './page'
import { together } from './together'

/** One card on a timeline. A conversation is there once, where something was last said in it. */
export interface TimelineItem {
  /** `kind` says what it is. A design shows nothing for a kind it doesn't know. */
  entry: Entry
  /** The conversation that a question, story or reply is part of. Null when it couldn't be loaded. */
  talk: ThreadCard | null
  /** Something in this conversation hasn't been heard yet. The backend doesn't keep this for a post, letter or memory. */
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
  const talks = new Map<ThreadId, ThreadCard>()
  const more = hold<'idle' | 'loading' | 'failed'>('idle')

  async function load(): Promise<Result<Omit<CirclePage, 'more' | 'timeline'>>> {
    const all = await together(
      ...[call('seeProfile', {}), call('seeCircle', { circleId }), call('seeCircleTimeline', { circleId })],
      ...[call('seeThreads', { circleId, limit: 50 }), call('seeNews', { limit: 50 })],
    )
    if (!all.ok) return all
    const [me, circle, page, threads, fresh] = all.data
    for (const thread of threads.items) talks.set(thread.id, thread)
    await loadTalksOf(page.items)
    news = new Set(fresh.items.map(({ threadId }) => threadId))
    begin(page)
    return { ok: true, data: { me, circle } }
  }

  /** Only those that aren't among the last questions. */
  async function loadTalksOf(some: Entry[]): Promise<void> {
    const missing = new Set(some.flatMap(({ turn }) => (turn && !talks.has(turn.threadId) ? [turn.threadId] : [])))
    const seen = await Promise.all([...missing].map((threadId) => call('seeThread', { threadId })))
    for (const thread of seen) if (thread.ok) talks.set(thread.data.id, cardOf(thread.data))
  }

  /** Puts the first page on top of the older ones they have asked for. */
  function begin(page: Page): void {
    const known = new Set(entries.map(({ id }) => id))
    const last = page.next === null ? undefined : page.items.findLast(({ id }) => known.has(id))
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

  const page = createPage(load, everyMs)

  function now(): PageState<CirclePage> {
    const state = page.now()
    if (state.show !== 'ready') return state
    const waiting = more.now()
    const left = next === null ? 'none' : 'there'
    const data: CirclePage = {
      ...state.data,
      timeline: itemsOf(entries, talks, news),
      more: waiting === 'idle' ? left : waiting,
    }
    return { show: 'ready', data }
  }
  // React wants the same answer until something has changed.
  const state = hold(now())
  const tell = () => {
    state.set(now())
  }
  page.watch(tell)
  more.watch(tell)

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
      if (older.ok) await loadTalksOf(older.data.items)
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

function itemsOf(entries: Entry[], talks: Map<ThreadId, ThreadCard>, news: Set<ThreadId>): TimelineItem[] {
  const shown = new Set<ThreadId>()
  return entries.flatMap((entry) => {
    const threadId = entry.turn?.threadId
    if (!threadId) return [{ entry, talk: null, isNew: false }]
    if (shown.has(threadId)) return []
    shown.add(threadId)
    return [{ entry, talk: talks.get(threadId) ?? null, isNew: news.has(threadId) }]
  })
}

function cardOf({ id, circleId, askedBy, teller, title, turns }: Thread): ThreadCard {
  const waiting = !turns.some(({ kind }) => kind === 'story')
  const named = { id, circleId, askedBy, teller, waiting, ...(title !== undefined && { title }) }
  const question = turns.find(({ kind }) => kind === 'question')
  if (!question) return { ...named, askedAt: '', question: null, readAloud: null }
  const { createdAt: askedAt, text, readAloud, forChild, check } = question
  return { ...named, askedAt, question: text, readAloud, ...(forChild && { forChild }), ...(check && { check }) }
}
