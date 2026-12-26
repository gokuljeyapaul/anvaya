import type { ChildHere, Circle, CircleId, Profile } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { madeOf } from './held'
import type { Flow } from './held'
import { createOlder } from './older'
import type { TimelineShown } from './older'
import { createPage } from './page'
import type { PageState } from './page'
import { together } from './together'

/** The last to arrive comes first. */
export interface CirclePage extends TimelineShown {
  circle: Circle
  /** Those whose every parent has said yes. They aren't members: show them with their parents, as in "with Meera". */
  children: ChildHere[]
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

export function createCircle({ call, circleId, everyMs }: CircleNeeds): CircleFlow {
  const older = createOlder((before) => call('seeCircleTimeline', { circleId, before }))

  async function load(): Promise<Result<{ me: Profile; circle: Circle; children: ChildHere[] }>> {
    const coming = call('seeCircleChildren', { circleId })
    const all = await together(
      ...[call('seeProfile', {}), call('seeCircle', { circleId }), call('seeCircleTimeline', { circleId })],
      call('seeNews', { limit: 50 }),
    )
    if (!all.ok) return all
    const [me, circle, first, news] = all.data
    await older.begin(first, news)
    const children = await coming
    return { ok: true, data: { me, circle, children: children.ok ? children.data.items : [] } }
  }

  const page = createPage(load, everyMs)
  const state = madeOf([page, older], (): PageState<CirclePage> => {
    const now = page.now()
    return now.show === 'ready' ? { show: 'ready', data: { ...now.data, ...older.now() } } : now
  })

  return { now: state.now, watch: state.watch, open: page.open, close: page.close, more: older.more }
}
