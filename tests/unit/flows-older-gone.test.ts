import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { createChildPosts } from '../../web/src/flows/child-posts'
import { createCircle } from '../../web/src/flows/circle'
import type { Kept } from '../../web/src/flows/looking'
import { createTimeline } from '../../web/src/flows/timeline'
import { no, scripted, yes } from '../support/flows'

const HOME = { id: 'home', name: 'Raman family', members: [] }
const card = (id: string) => ({ id, kind: 'post', isNew: false, arrivedAt: id, post: { id } })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

interface Shown {
  show: string
  data?: { timeline?: { entry: { id: string } }[]; posts?: { id: string }[]; more: string }
}
interface Looked {
  now: () => unknown
  open: () => Promise<void>
  more: () => Promise<void>
  kept: Pick<Kept, 'look'> & Partial<Kept>
}

const aTimeline = (call: Call) => createTimeline({ call, everyMs: 10_000 })
const KINDS: Record<string, { asks: string; made: (call: Call) => Looked | Promise<Looked> }> = {
  'a circle': {
    asks: 'seeCircleTimeline',
    made: (call) => createCircle({ call, circleId: 'home' as never, everyMs: 10_000 }),
  },
  'their own timeline': { asks: 'seeTimeline', made: aTimeline },
  'a search': {
    asks: 'seeTimeline',
    async made(call) {
      const flow = aTimeline(call)
      await flow.find({ by: 'happened', on: { year: 1974 } })
      return flow
    },
  },
  'posts for a child': { asks: 'seeChildPosts', made: (call) => createChildPosts(call, 'k' as never) },
}
const SHARED = Object.keys(KINDS).filter((kind) => kind !== 'posts for a child')

/** Three pages of two. The first is open. */
async function opens(kind: string) {
  const known = KINDS[kind]
  if (!known) throw new Error(`Nothing is called ${kind}`)
  const all = ['f', 'e', 'd', 'c', 'b', 'a']
  const people = { seeProfile: yes({ id: 'meera' }), seeCircles: yes({ items: [HOME], next: null }) }
  const others = scripted({ ...people, seeCircle: yes(HOME) })
  const older = {
    isOffline: false,
    /** Set it, and answers wait until the test lets them go. */
    holds: null as (() => void)[] | null,
    input: {} as object,
  }
  const call = (async (name: string, input: { before?: string }) => {
    if (name !== known.asks) return others.call(name as never, input as never)
    const { before } = input
    const from = before === undefined ? 0 : all.findIndex((id) => id <= before)
    const items = from < 0 ? [] : all.slice(from, from + 2)
    const next = from < 0 ? null : (all[from + 2] ?? null)
    if (before === undefined) return yes({ items: items.map(card), next })
    older.input = input
    const answer = older.isOffline ? no('offline') : yes({ items: items.map(card), next })
    const { holds } = older
    if (holds) await new Promise<void>((resolve) => holds.push(resolve))
    return answer
  }) as unknown as Call
  const flow = await known.made(call)
  await flow.open()
  const passes = () => vi.advanceTimersByTimeAsync(0)
  return {
    ...{ flow, older, passes },
    seen() {
      const { show, data } = flow.now() as Shown
      if (!data) return show
      const ids = data.timeline?.map(({ entry }) => entry.id) ?? data.posts?.map(({ id }) => id) ?? []
      return `${ids.join('')} ${data.more}`
    },
    takesBack: (id: string) => all.splice(all.indexOf(id), 1),
    rings: async (isLess = true) => {
      flow.kept.look(isLess)
      await passes()
    },
    /** What is asked for from now on is answered with what there is now, but later. */
    holds: () => {
      const held: (() => void)[] = []
      older.holds = held
      return async () => {
        for (const go of held) go()
        await passes()
      }
    },
  }
}

describe.each(Object.keys(KINDS))('what was taken back from the older ones of %s', (kind) => {
  it('goes at the ring, and all else stays', async () => {
    const { flow, older, rings, ...on } = await opens(kind)
    await flow.more()
    await flow.more()
    expect(on.seen()).toBe('fedcba none')
    on.takesBack('b')
    await rings()
    expect(on.seen()).toBe('fedca none')
    if (kind === 'a search') expect(older.input).toMatchObject({ order: 'happened', from: '1974-01-01' })
  })

  it('doesn’t stay when only the first ones can be asked for', async () => {
    const { flow, older, rings, ...on } = await opens(kind)
    await flow.more()
    await flow.more()
    on.takesBack('b')
    older.isOffline = true
    await rings()
    expect(on.seen()).toBe('fe there')
    // They can go on from there.
    older.isOffline = false
    await flow.more()
    await flow.more()
    expect(on.seen()).toBe('fedca none')
  })

  it('doesn’t come with older ones that were on their way', async () => {
    const { flow, older, rings, holds, ...on } = await opens(kind)
    await flow.more()
    const letsGo = holds()
    void flow.more()
    on.takesBack('b')
    older.holds = null
    await rings()
    expect(on.seen()).toBe('fedc loading')
    await letsGo()
    expect(on.seen()).toBe('fedca none')
  })

  it('goes also while even older ones are on their way', async () => {
    const { flow, older, rings, holds, ...on } = await opens(kind)
    await flow.more()
    const letsGo = holds()
    void flow.more()
    on.takesBack('c')
    older.holds = null
    await rings()
    expect(on.seen()).toBe('fedb loading')
    await letsGo()
    expect(on.seen()).toBe('fedba none')
  })

  it('stays when nothing was taken back and only the first ones can be asked for', async () => {
    const { flow, older, rings, ...on } = await opens(kind)
    await flow.more()
    older.isOffline = true
    await rings(false)
    expect(on.seen()).toBe('fedc there')
  })

  it('doesn’t come back with an answer from before that comes late', async () => {
    const { flow, older, holds, ...on } = await opens(kind)
    await flow.more()
    const letsGo = holds()
    void flow.open()
    await on.passes()
    on.takesBack('c')
    older.holds = null
    await flow.open()
    expect(on.seen()).toBe('fedb there')
    await letsGo()
    expect(on.seen()).toBe('fedb there')
    await flow.more()
    expect(on.seen()).toBe('fedba none')
  })
})

it.each(SHARED)('nothing older is there under a cover, nor afterwards before it was asked for: %s', async (kind) => {
  const { flow, older, holds, passes, ...on } = await opens(kind)
  await flow.more()
  const letsGo = holds()
  flow.kept.cover?.()
  await passes()
  expect(on.seen()).toBe('loading')
  older.holds = null
  await letsGo()
  expect(on.seen()).toBe('fedc there')
  on.takesBack('c')
  older.isOffline = true
  flow.kept.cover?.()
  await passes()
  expect(on.seen()).toBe('fe there')
})
