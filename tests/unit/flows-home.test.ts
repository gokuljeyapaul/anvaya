import { describe, expect, it } from 'vitest'
import { circlesInOrder, createHome } from '../../web/src/flows/home'
import { createJoin } from '../../web/src/flows/join'
import { createStartCircle } from '../../web/src/flows/start-circle'
import { no, NO_PASSKEYS, scripted, yes } from '../support/flows'

const ARJUN = { id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true }
const circle = (id: string, pinned: number | null = null, lastArrivedAt: string | null = null) => ({
  ...{ id, name: id, members: [], pinned, lastArrivedAt, hasNew: false },
})
const list = (...items: unknown[]) => yes({ items, next: null })
const at = (day: number) => `2026-12-${String(day)}T09:00:00.000Z`

async function home(circles: unknown[], more: object = {}) {
  const backend = scripted({
    ...{ seeProfile: yes(ARJUN), seeCircles: list(...circles), seeNews: list(), seeEnvelopes: list() },
    ...{ pinCircles: yes({ done: true }), ...more },
  })
  const flow = createHome(backend.call)
  await flow.open()
  const pins = () => backend.asked.filter(({ name }) => name === 'pinCircles').map(({ input }) => input)
  return { backend, flow, pins }
}

describe('their own letters on their way', () => {
  it.each([
    [yes({ items: [], next: null, sentOnTheWay: 2 }), 2],
    [list(), 0],
    // The page is there without them, as it is without the envelopes.
    [no('internal'), 0],
  ])('are a number that needs no second request', async (seeEnvelopes, sentOnTheWay) => {
    const { backend, flow } = await home([], { seeEnvelopes })
    expect(flow.now()).toMatchObject({ show: 'ready', data: { sentOnTheWay } })
    expect(backend.asked.map(({ name }) => name)).not.toContain('seeLetters')
  })
})

describe('their circles in order', () => {
  it('has the pinned ones first, as they chose, and then the one where something arrived last', () => {
    const circles = [
      ...[circle('empty'), circle('second', 2), circle('older', null, at(10))],
      ...[circle('newer', null, at(20)), circle('first', 1, at(11))],
    ]
    const names = circlesInOrder(circles as never).map(({ id }) => id)
    expect(names).toEqual(['first', 'second', 'newer', 'older', 'empty'])
  })
})

describe('pinning', () => {
  it('sends all of them each time, the new one last, and then shows what the backend has', async () => {
    const { backend, flow, pins } = await home([circle('a', 2), circle('b', 1), circle('c')])
    backend.answers.seeCircles = list(circle('a', 2), circle('b', 1), circle('c', 3))
    await flow.pin('c' as never, true)
    expect(pins()).toEqual([{ circleIds: ['b', 'a', 'c'] }])
    expect(flow.now()).toMatchObject({
      data: { circles: [{}, {}, { id: 'c', pinned: 3 }], pinning: { is: 'idle' } },
    })
    await flow.pin('a' as never, false)
    expect(pins()[1]).toEqual({ circleIds: ['b', 'c'] })
  })

  it('asks nothing when it is so already, and says when three are pinned', async () => {
    const { flow, pins } = await home([circle('a', 1), circle('b', 2), circle('c', 3), circle('d')])
    await flow.pin('a' as never, true)
    await flow.pin('d' as never, false)
    expect(flow.now()).toMatchObject({ data: { pinning: { is: 'idle' } } })
    await flow.pin('d' as never, true)
    expect(flow.now()).toMatchObject({ data: { pinning: { is: 'refused', why: 'three_pinned' } } })
    expect(pins()).toEqual([])
  })

  it('takes one at a time, and leaves everything as it was when it was refused', async () => {
    const { flow, pins } = await home([circle('a'), circle('b')], { pinCircles: no('offline') })
    await Promise.all([flow.pin('a' as never, true), flow.pin('b' as never, true)])
    expect(pins()).toHaveLength(1)
    expect(flow.now()).toMatchObject({
      data: { circles: [{ pinned: null }, {}], pinning: { is: 'refused', why: 'offline' } },
    })
  })
})

it('says when they are in as many circles as one can be, starting one or joining', async () => {
  const start = createStartCircle(scripted({ startCircle: no('too_many_circles') }).call)
  await start.start('Raman family')
  expect(start.now()).toMatchObject({ show: 'form', trouble: 'too_many_circles' })

  const answers = { seeInvitation: yes({}), seeProfile: yes(ARJUN), acceptInvitation: no('too_many_circles') }
  const join = createJoin(scripted(answers).call, NO_PASSKEYS)
  await join.open()
  await join.accept()
  expect(join.now()).toMatchObject({ show: 'invitation', trouble: 'too_many_circles' })
})
