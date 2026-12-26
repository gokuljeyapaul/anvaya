import type { Circle, CircleId, Profile } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { madeOf } from './held'
import type { Flow } from './held'
import type { Kept } from './looking'
import { createOlder } from './older'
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
  kept: Kept
}

interface CircleNeeds {
  call: Call
  circleId: CircleId
  everyMs: number
}

export function createCircle({ call, circleId, everyMs }: CircleNeeds): CircleFlow {
  const older = createOlder((before) => call('seeCircleTimeline', { circleId, before }))

  async function load(): Promise<Result<{ me: Profile; circle: Circle }>> {
    const all = await together(
      ...[call('seeProfile', {}), call('seeCircle', { circleId }), call('seeCircleTimeline', { circleId })],
    )
    if (!all.ok) return all
    const [me, circle, first] = all.data
    await older.begin(first)
    return { ok: true, data: { me, circle } }
  }

  const page = createPage(load, everyMs)
  const state = madeOf([page, older], (): PageState<CirclePage> => {
    const now = page.now()
    return now.show === 'ready' ? { show: 'ready', data: { ...now.data, ...older.now() } } : now
  })

  return { now: state.now, watch: state.watch, open: page.open, close: page.close, kept: page.kept, more: older.more }
}
