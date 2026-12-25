import type { Circle, NewsItem, Person } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import { send } from './circles'

export interface List<T> {
  items: T[]
  next: string | null
}
export type Paged = Partial<{ before: string; limit: number }>

export const seeCircles = (call: Call) => send<List<Circle>>(call, 'seeCircles', {})
export const seeNews = (call: Call, paging: Paged = {}) => send<List<NewsItem>>(call, 'seeNews', paging)

export interface AtHome {
  me: Person
  circles: Circle[]
  news: NewsItem[]
}

/** What somebody finds when they come back: who they are, their circles, and what is new. */
export async function atHome(call: Call): Promise<Result<AtHome>> {
  const me = await call('seeProfile', {})
  if (!me.ok) return me
  const circles = await seeCircles(call)
  if (!circles.ok) return circles
  const news = await seeNews(call, { limit: 50 })
  // The rest of a profile is for its owner alone, and has tests of its own.
  const { id, name, language, joined } = me.data
  return news.ok
    ? { ok: true, data: { me: { id, name, language, joined }, circles: circles.data.items, news: news.data.items } }
    : news
}
