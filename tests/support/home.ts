import type { Circle, Named, NewsItem as Item, Person } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import { send } from './circles'
import { must } from './people'
import type { World } from './world'

export interface List<T> {
  items: T[]
  next: string | null
}
/** `arrivedAt` is when it was first there for the person looking, as on a timeline. */
export type NewsItem = Omit<Item, 'createdAt' | 'from'> & { arrivedAt: string; from: Named }
export type Paged = Partial<{ before: string; limit: number }>

export const seeCircles = (call: Call) => send<List<Circle>>(call, 'seeCircles', {})
export const seeNews = (call: Call, paging: Paged = {}) => send<List<NewsItem>>(call, 'seeNews', paging)

/** Says that they have heard a thread up to this turn, and nothing after it. */
export const markHeard = (call: Call, threadId: string, turnId: string) =>
  send<object>(call, 'markHeard', { threadId, turnId })
/** Opens a thread, and says that they have heard all that is there. */
export async function hearsThread(call: Call, threadId: string): Promise<void> {
  const { turns } = must(await send<{ turns: { id: string }[] }>(call, 'seeThread', { threadId }))
  must(await markHeard(call, threadId, turns.at(-1)?.id ?? ''))
}

/** As if everything said so far had been said, and confirmed, this long ago, to whoever was there already. */
export const daysPass = ({ db }: Pick<World, 'db'>, days: number) =>
  db.query(
    `with came as (update circle_member set came_at = came_at - $1 * interval '1 day')
     update turn set created_at = created_at - $1 * interval '1 day',
            speaker_confirmed_at = speaker_confirmed_at - $1 * interval '1 day'`,
    [days],
  )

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
