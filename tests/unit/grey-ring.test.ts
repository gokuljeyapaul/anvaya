import type { CircleAtHome } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { onRing, placeOn } from '../../web-grey/src/ring'

const circles = (count: number, more: Record<number, Partial<CircleAtHome>> = {}) =>
  Array.from({ length: count }, (_, i) => {
    const plain = { id: `c${String(i)}`, pinned: null, lastArrivedAt: null, hasNew: false }
    return { ...plain, ...more[i] } as CircleAtHome
  })
const idsOf = (all: CircleAtHome[]) => all.map(({ id }) => id)

describe('the ring of circles at home', () => {
  it('shows up to six, each always in the same place, whatever is new', () => {
    const all = circles(6, { 5: { hasNew: true, lastArrivedAt: '2026-12-26T10:00:00.000Z' } })
    expect(onRing(all)).toEqual({ shown: all, more: 0 })
  })

  it('has the pinned ones first, as they chose', () => {
    const { shown } = onRing(circles(4, { 1: { pinned: 2 }, 3: { pinned: 1 } }))
    expect(idsOf(shown)).toEqual(['c3', 'c1', 'c0', 'c2'])
  })

  it('never shows more than six, and says how many are in the list', () => {
    const lastArrivedAt = '2026-12-26T10:00:00.000Z'
    const { shown, more } = onRing(circles(14, { 7: { pinned: 1 }, 9: { lastArrivedAt }, 12: { hasNew: true } }))
    expect(idsOf(shown)).toEqual(['c7', 'c12', 'c9', 'c0', 'c1'])
    expect(more).toBe(9)
  })

  it('puts no two in the same place', () => {
    for (let total = 1; total <= 6; total += 1) {
      const places = circles(total).map((_, n) => JSON.stringify(placeOn(n, total)))
      expect(new Set(places).size).toBe(total)
    }
  })
})
