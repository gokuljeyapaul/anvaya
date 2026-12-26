import type { Circle, Envelope, Member, Named, NewsItem, Profile } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { together } from './together'

export interface Home {
  me: Profile
  circles: Circle[]
  /** What they haven't heard yet, the last to reach them first. */
  news: NewsItem[]
  /** Letters to them that haven't landed. Only who each is from, and the day it comes. */
  envelopes: Envelope[]
}

export async function loadHome(call: Call): Promise<Result<Home>> {
  const coming = call('seeEnvelopes', {})
  const all = await together(call('seeProfile', {}), call('seeCircles', {}), call('seeNews', {}))
  if (!all.ok) return all
  const envelopes = await coming
  const [me, circles, news] = all.data
  return {
    ok: true,
    data: { me, circles: circles.items, news: news.items, envelopes: envelopes.ok ? envelopes.data.items : [] },
  }
}

/** What the person looking calls somebody, such as "Appa", or else their own name. Null once they closed their account. */
export function nameIn(members: Pick<Member, 'id' | 'callName'>[], { personId, name }: Named): string | null {
  return members.find(({ id }) => id === personId)?.callName ?? name
}
