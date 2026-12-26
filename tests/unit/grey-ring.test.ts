import type { Circle, NewsItem } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { inOrder, onRing, placeOn } from '../../web-grey/src/ring'

const circles = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `c${String(i)}` }) as Circle)
const news = (...ids: string[]) => ids.map((circleId) => ({ circleId }) as NewsItem)
const idsOf = (all: Circle[]) => all.map(({ id }) => id)

describe('the ring of circles at home', () => {
  it('shows up to six, each always in the same place', () => {
    expect(onRing(circles(6), news('c5'))).toEqual({ shown: circles(6), more: 0 })
  })

  it('never shows more than six, and says how many are in the list', () => {
    const { shown, more } = onRing(circles(14), news('c12'))
    expect(idsOf(shown)).toEqual(['c12', 'c0', 'c1', 'c2', 'c3'])
    expect(more).toBe(9)
  })

  it('lists every circle once, those with something new first', () => {
    expect(idsOf(inOrder(circles(4), news('c2', 'c2')))).toEqual(['c2', 'c0', 'c1', 'c3'])
  })

  it('puts no two in the same place', () => {
    for (let total = 1; total <= 6; total += 1) {
      const places = circles(total).map((_, n) => JSON.stringify(placeOn(n, total)))
      expect(new Set(places).size).toBe(total)
    }
  })
})
