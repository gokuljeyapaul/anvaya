import type { EndpointName } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTruePage } from '../../web/src/changes/true-page'
import type { Joining } from '../../web/src/changes/true-page'
import { createCircle } from '../../web/src/flows/circle'
import { createHome } from '../../web/src/flows/home'
import { createOverheard } from '../../web/src/flows/overheard'
import { createThing } from '../../web/src/flows/thing'
import { createTimeline } from '../../web/src/flows/timeline'
import { no, scripted, yes } from '../support/flows'
import { aChildsPhone, aThing, list, meera } from '../support/true-page'

const HOME = { id: 'home', name: 'Raman family', members: [], pinned: null }
const card = (isNew: boolean) => list({ id: 'p', kind: 'post', from: { personId: 'arjun' }, arrivedAt: '1', isNew })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

/** A list and what is opened from it, side by side, without a live line. */
function beside(answers: object = {}) {
  const script = scripted({
    ...{ seeProfile: meera, seeCircles: list(HOME), seeCircle: yes(HOME), seeNews: list(), seeEnvelopes: list() },
    ...{ seePost: aThing(), markSeen: yes({ done: true }), seeTimeline: card(true), seeCircleTimeline: card(true) },
    ...answers,
  })
  const overheard = createOverheard()
  const page = createTruePage({ call: script.call, overheard, childsPhone: aChildsPhone() })
  const call = overheard.listenIn(script.call)
  overheard.watchSeen(page.seen)
  const joins = async (flow: { kept: Joining; open: () => Promise<void> }) => {
    page.join(flow.kept)
    await flow.open()
  }
  const opensPost = async () => {
    script.answers.seeTimeline = script.answers.seeCircleTimeline = card(false)
    await joins(createThing(call, { kind: 'post', id: 'p' as never }))
    await vi.advanceTimersByTimeAsync(0)
  }
  return { script, call, joins, opensPost, asked: (name: EndpointName) => script.times(name) }
}

describe('a list beside what was opened from it', () => {
  it('is no longer new on a timeline, at once and without a line', async () => {
    const { call, joins, opensPost } = beside()
    const timeline = createTimeline({ call, everyMs: 10_000 })
    const isNew = () => {
      const now = timeline.now()
      return now.show === 'ready' && now.data.timeline[0]?.isNew
    }
    await joins(timeline)
    expect(isNew()).toBe(true)
    await opensPost()
    expect(isNew()).toBe(false)
  })

  it('is no longer new in a circle', async () => {
    const { call, joins, opensPost } = beside()
    const circle = createCircle({ call, circleId: 'home' as never })
    await joins(circle)
    await opensPost()
    const now = circle.now()
    expect(now.show === 'ready' && now.data.timeline[0]?.isNew).toBe(false)
  })

  it('asks home again after a story was heard', async () => {
    const { call, joins, asked } = beside({ markHeard: yes({ done: true }) })
    await joins(createHome(call))
    const before = asked('seeNews')
    await call('markHeard', { threadId: 't' as never, turnId: 's' as never })
    await vi.advanceTimersByTimeAsync(0)
    expect(asked('seeNews')).toBe(before + 1)
  })

  it('asks for what was opened only once, and for nothing when it could not be said', async () => {
    const { call, joins, opensPost, asked, script } = beside()
    await joins(createTimeline({ call, everyMs: 10_000 }))
    await opensPost()
    expect(asked('seePost')).toBe(1)
    const before = asked('seeTimeline')
    script.answers.markSeen = no('offline')
    await opensPost()
    expect(asked('seeTimeline')).toBe(before)
  })
})
