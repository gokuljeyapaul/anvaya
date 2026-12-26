import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createChildCircles } from '../../web/src/flows/child-circles'
import { createMyTag } from '../../web/src/flows/my-tag'
import { createParentRequests } from '../../web/src/flows/parent-requests'
import { no, scripted, yes } from '../support/flows'

const list = (...items: unknown[]) => yes({ items, next: null })
const member = (id: string) => ({ id, name: id, callName: null, joined: true, role: 'core' })
const FAMILY = { id: 'family', name: 'The family', withoutChildren: false, members: [member('arjun'), member('appa')] }
const BUJJI = { id: 'b', name: 'Bujji', parents: [] }
const REQUEST = { childId: 'b', name: 'Bujji', askedBy: { personId: 'meera', name: 'Meera' }, circles: [] }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

function answersOf() {
  const backend = scripted({
    ...{ seeProfile: yes({ id: 'arjun', name: 'Arjun' }), seeCircle: yes(FAMILY), seeCircles: list(FAMILY) },
    ...{ seeMyTag: yes({ tag: null, suggested: null }), seeCircleChildren: list(BUJJI), seeChildren: list() },
    ...{ seeChild: yes(BUJJI), seeChildCircles: list(), seeParents: list(), seeParentRequests: list(REQUEST) },
  })
  const flows = {
    'who I am here': createMyTag(backend.call, 'family' as never),
    'where a child is': createChildCircles(backend.call, 'b' as never),
    'who asks me': createParentRequests(backend.call),
  }
  return { backend, flows }
}
const PAGES = ['who I am here', 'where a child is', 'who asks me'] as const

describe('a page with children of others', () => {
  it.each(PAGES)('hears it at once when one is kept out: %s', async (page) => {
    const { backend, flows } = answersOf()
    const flow = flows[page]
    await flow.open()
    expect(JSON.stringify(flow.now())).toContain('Bujji')
    for (const name of ['seeCircleChildren', 'seeParentRequests'] as const) backend.answers[name] = list()
    backend.answers.seeChild = no('not_found')
    flow.kept.look(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(JSON.stringify(flow.now())).not.toContain('Bujji')
    flow.close()
  })

  it.each(PAGES)('is covered while nobody can be reached, and comes back: %s', async (page) => {
    const { backend, flows } = answersOf()
    const flow = flows[page]
    await flow.open()
    const before = { ...backend.answers }
    for (const name of Object.keys(before) as (keyof typeof before)[]) backend.answers[name] = no('offline')
    flow.kept.cover()
    await vi.advanceTimersByTimeAsync(0)
    expect(flow.now()).toEqual({ show: 'offline' })
    Object.assign(backend.answers, before)
    flow.kept.uncover()
    await vi.advanceTimersByTimeAsync(0)
    expect(flow.now().show).toBe('ready')
    flow.close()
  })
})
