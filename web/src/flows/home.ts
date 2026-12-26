import { MOST_PINNED } from '@anvaya/shared'
import type { CircleAtHome, CircleId, Envelope, Member, Named, NewsItem, ParentRequest, Profile } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { hold, madeOf } from './held'
import { asList } from './looking'
import type { KeptList } from './looking'
import { createPage, troubleWith } from './page'
import type { KeptPage, PageTrouble } from './page'
import { together } from './together'

export interface Home {
  me: Profile
  /** The oldest first, so each keeps its place. `circlesInOrder` has the pinned ones in front. */
  circles: CircleAtHome[]
  /** What they haven't heard yet, the last to reach them first. */
  news: NewsItem[]
  /** Letters to them that haven't landed. Only who each is from, and the day it comes. */
  envelopes: Envelope[]
  /** Somebody asks them to look after a child together: `useParentRequests`. */
  parentRequests: ParentRequest[]
  /** How many of their own haven't arrived everywhere. `useLettersOut` lists them. */
  sentOnTheWay: number
}

export async function loadHome(call: Call): Promise<Result<Home>> {
  const coming = call('seeEnvelopes', {})
  const asking = call('seeParentRequests', {})
  const all = await together(call('seeProfile', {}), call('seeCircles', {}), call('seeNews', {}))
  if (!all.ok) return all
  const envelopes = await coming
  const requests = await asking
  const [me, circles, news] = all.data
  return {
    ok: true,
    data: {
      ...{ me, circles: circles.items, news: news.items },
      envelopes: envelopes.ok ? envelopes.data.items : [],
      sentOnTheWay: envelopes.ok ? (envelopes.data.sentOnTheWay ?? 0) : 0,
      parentRequests: requests.ok ? requests.data.items : [],
    },
  }
}

/** What the person looking calls somebody, such as "Appa", or else their own name. Null once they closed their account. */
export function nameIn(members: Pick<Member, 'id' | 'callName'>[], { personId, name }: Named): string | null {
  return members.find(({ id }) => id === personId)?.callName ?? name
}

/** The pinned ones first, as they chose, and then the one where something arrived last. */
export function circlesInOrder(circles: CircleAtHome[]): CircleAtHome[] {
  const others = circles.filter(({ pinned }) => pinned === null)
  return [
    ...pinnedOf(circles),
    ...others.toSorted((one, other) => (other.lastArrivedAt ?? '').localeCompare(one.lastArrivedAt ?? '')),
  ]
}

const pinnedOf = (circles: CircleAtHome[]) =>
  circles.filter(({ pinned }) => pinned !== null).toSorted((one, other) => Number(one.pinned) - Number(other.pinned))

/** At `three_pinned`, one has to go before another can come. */
export type Pinning =
  { is: 'idle' } | { is: 'working'; circleId: CircleId } | { is: 'refused'; why: 'three_pinned' | PageTrouble }

export type HomePage = Home & { pinning: Pinning }

export interface HomeFlow extends KeptPage<HomePage> {
  kept: KeptList
  /** Puts it after those that are pinned, or takes it away. Nobody else sees it. */
  pin: (circleId: CircleId, pinned: boolean) => Promise<void>
}

export function createHome(call: Call, everyMs?: number): HomeFlow {
  const page = createPage(() => loadHome(call), everyMs)
  const pinning = hold<Pinning>({ is: 'idle' })
  const state = madeOf([page, pinning], () => {
    const seen = page.now()
    return seen.show === 'ready' ? { ...seen, data: { ...seen.data, pinning: pinning.now() } } : seen
  })

  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    kept: asList(page.kept),
    async pin(circleId, pinned) {
      const seen = page.now()
      if (seen.show !== 'ready' || pinning.now().is === 'working') return
      const before = pinnedOf(seen.data.circles).map(({ id }) => id)
      if (before.includes(circleId) === pinned) return
      const circleIds = pinned ? [...before, circleId] : before.filter((id) => id !== circleId)
      if (circleIds.length > MOST_PINNED) {
        pinning.set({ is: 'refused', why: 'three_pinned' })
        return
      }
      pinning.set({ is: 'working', circleId })
      const done = await call('pinCircles', { circleIds })
      // At `not_found` they aren't in one of them any more, and then the list is out of date too.
      if (done.ok || done.error === 'not_found') await page.open()
      pinning.set(done.ok ? { is: 'idle' } : { is: 'refused', why: troubleWith(done.error) })
    },
  }
}
