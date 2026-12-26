import type { Circle, CircleId, Profile } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { madeOf } from './held'
import type { Flow } from './held'
import { asList } from './looking'
import type { KeptList } from './looking'
import { arrivedAt, createOlder, timelineOf } from './older'
import type { TimelineShown } from './older'
import { createPage } from './page'
import type { PageState } from './page'
import { together } from './together'

/** The last to arrive comes first. */
export interface CirclePage extends TimelineShown {
  circle: Circle
}

export interface CircleFlow extends Flow<PageState<CirclePage>> {
  open: () => Promise<void>
  close: () => void
  more: () => Promise<void>
  kept: KeptList
}

interface CircleNeeds {
  call: Call
  circleId: CircleId
  everyMs: number
}

export function createCircle({ call, circleId, everyMs }: CircleNeeds): CircleFlow {
  const older = createOlder((before) => call('seeCircleTimeline', { circleId, before }), arrivedAt)

  async function load(mayStay: () => boolean): Promise<Result<{ me: Profile; circle: Circle }>> {
    const begin = older.begin()
    const all = await together(
      ...[call('seeProfile', {}), call('seeCircle', { circleId }), call('seeCircleTimeline', { circleId })],
    )
    if (!all.ok) return all
    const [me, circle, first] = all.data
    await begin(first, mayStay)
    return { ok: true, data: { me, circle } }
  }

  const page = createPage(load, everyMs)
  const state = madeOf([page, older], (): PageState<CirclePage> => {
    const now = page.now()
    return now.show === 'ready' ? { show: 'ready', data: { ...now.data, ...timelineOf(older) } } : now
  })

  return {
    now: state.now,
    watch: state.watch,
    open: page.open,
    close: page.close,
    kept: asList(page.kept),
    more: older.more,
  }
}
