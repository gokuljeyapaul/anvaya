import type { Circle, NewsItem, Profile, Thread } from '@anvaya/shared'
import type { Call, Result } from '../api/client'

interface Home {
  me: Profile
  circles: Circle[]
  /** The newest first. More of it comes with `seeNews`. */
  news: NewsItem[]
}

export type Page =
  | { show: 'home'; home: Home }
  | { show: 'thread'; thread: Thread }
  /** `then` is where to go afterwards. */
  | { show: 'sign_in'; then: string }
  /** `/sign-up` — create a new account. */
  | { show: 'sign_up' }
  /** The `/reset-password` page. `token` comes from the URL hash. */
  | { show: 'reset_password'; token: string | null }
  /** The `/join` page. `token` comes from the URL hash. */
  | { show: 'join'; token: string | null }
  /** The `/answer` page. `token` is the private link token from the URL hash. */
  | { show: 'answer'; token: string | null }
  /** `/circle` — the family member list. */
  | { show: 'circle' }
  /** `/ask` — pick a person and record or type a question. */
  | { show: 'ask' }
  /** `/timeline` — the family timeline grouped by day. */
  | { show: 'timeline' }
  /** `/cocoon` — the private journal. */
  | { show: 'cocoon' }
  /** `/show` — the shadow puppet show. */
  | { show: 'show' }
  /** Says the same thing whether it is someone else's or was never there. */
  | { show: 'nothing_here' }
  | { show: 'try_again' }

const THREAD = /^\/threads\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/

const STATIC: Partial<Record<string, Page>> = {
  '/circle': { show: 'circle' },
  '/ask': { show: 'ask' },
  '/timeline': { show: 'timeline' },
  '/cocoon': { show: 'cocoon' },
  '/show': { show: 'show' },
  '/sign-up': { show: 'sign_up' },
  '/sign-in': { show: 'sign_in', then: '/' },
}

/** Decides what someone sees when they open Anvaya, or a link into it. Only known pages open. */
export async function openPage(call: Call, path: string, _search = '', hash = ''): Promise<Page> {
  const staticPage = STATIC[path]
  if (staticPage !== undefined) return staticPage
  /** Tokens travel after `#` so they never appear in server logs. */
  const token = hash.startsWith('#') && hash.length > 1 ? hash.slice(1) : null
  if (path === '/') return openHome(call)
  if (path === '/reset-password') return { show: 'reset_password', token }
  if (path === '/join') return { show: 'join', token }
  if (path === '/answer') return { show: 'answer', token }
  return openThread(call, path)
}

async function openHome(call: Call): Promise<Page> {
  const [me, circles, news] = await Promise.all([call('seeProfile', {}), call('seeCircles', {}), call('seeNews', {})])
  if (!me.ok) return refused(me.error, '/')
  if (!circles.ok) return refused(circles.error, '/')
  if (!news.ok) return refused(news.error, '/')
  return { show: 'home', home: { me: me.data, circles: circles.data.items, news: news.data.items } }
}

async function openThread(call: Call, path: string): Promise<Page> {
  const threadId = THREAD.exec(path)?.[1]
  if (threadId === undefined) return { show: 'nothing_here' }
  const thread = await call('seeThread', { threadId })
  return thread.ok ? { show: 'thread', thread: thread.data } : refused(thread.error, path)
}

function refused(error: Extract<Result<unknown>, { ok: false }>['error'], path: string): Page {
  if (error === 'sign_in_required') return { show: 'sign_in', then: path }
  return { show: error === 'not_found' ? 'nothing_here' : 'try_again' }
}
